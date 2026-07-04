# Projects Referential Integrity — Design

**Date:** 2026-07-05
**Status:** Approved (design), pending implementation plan
**Component:** Server projects layer (new) + provenance/brief write routes + client bootstrap

---

## Problem

`server/db/schema.sql` defines a `projects` table that no route has ever
inserted into or read from — it's schema-only dead weight. As a direct
consequence, `provenance_events.project_id` is an unvalidated free-text
string: any authenticated write succeeds against a `project_id` that was
never "created," so there is no referential integrity in the multi-project
model the product's own docs describe. This is the last remaining item from
the original whole-codebase gap analysis; every other finding from that pass
has since been closed (tamper-evident ledger, signed export, authenticated
writes, weighted metric).

## Goals (this cycle)

1. A provenance write (`POST /provenance/:projectId`, `POST /brief/generate`)
   fails with `404` if `projectId` does not reference a real, created project.
2. An authenticated client can create/ensure a project exists via
   `POST /api/projects`.
3. The client's hardcoded demo project is guaranteed to exist server-side
   before any write is attempted, without a project-switcher UI.

## Non-Goals (explicitly deferred)

- **No project-switcher UI, no list endpoint (`GET /api/projects`), no update
  endpoint.** The client continues to operate on a single hardcoded project;
  this cycle only makes that project a real, validated row instead of an
  arbitrary string.
- **No database-level foreign key constraint.** Verified that `node:sqlite`
  does enforce `FOREIGN KEY` constraints when `PRAGMA foreign_keys = ON` is
  set — this is a real, available option — but adding it now would enforce
  integrity even for direct `addEvent()` calls, which dozens of existing unit
  tests use to bypass the HTTP layer entirely. Retrofitting that would force
  every such test (across `provenanceService.test.js`, `brief.route.test.js`,
  `provenance.route.test.js`, `integration.test.js`) to create a project row
  first — a materially larger migration than this cycle's minimal scope.
  Documented here as a future defense-in-depth hardening cycle once the
  application-level check is proven out.
- **No `created_by` or other attribution field on `projects`.** Not needed for
  referential integrity; adding it would be scope creep beyond what this cycle
  asks for.

## Honest Scope Note

This closes referential integrity at the **application layer** (the two write
routes check existence before writing), not the **database layer**. A caller
with direct database access (already true of every raw-SQL tamper test in this
codebase) can still insert a `provenance_events` row with an unknown
`project_id`. This is an accepted, documented gap — see Non-Goals — not an
oversight.

---

## Components and Interfaces

| Unit | Responsibility | Depends on |
|---|---|---|
| `server/services/projectsService.js` | `createProjectsService(db)` → `{ getProject(id), ensureProject({id, title}), projectExists(id) }` | db only |
| `server/routes/projects.js` | `createProjectsRouter({ projectsService, requireAuth })` → `POST /` (ensure) | projectsService, requireAuth |
| `server/routes/provenance.js` | `POST /:projectId` gains a `projectsService.projectExists` check before writing | projectsService |
| `server/routes/brief.js` | `POST /generate` gains the same check, before calling the generator | projectsService |
| `server/app.js` | Builds `projectsService` once; mounts `/api/projects`; injects `projectsService` into both write routers | projectsService |
| `client/src/lib/apiClient.js` | `ensureProject({id, title})` — authenticated, mirrors `generateBrief`'s auth header | authToken |
| `client/src/pages/Home.jsx` | Existing mount effect gains an `ensureProject` call alongside its current `getProvenance`/`verifyProvenance` calls | apiClient |

### `projectsService` contract

- `getProject(id)` → `{ id, title, createdAt } | null`.
- `ensureProject({ id, title })` → idempotent upsert. If a project with `id`
  already exists, returns that **existing** row unmodified (the provided
  `title` is ignored on a repeat call — no update semantics in this cycle).
  Otherwise inserts `{ id, title: title ?? null, createdAt: new
  Date().toISOString() }` and returns it — an omitted `title` stores `null`,
  matching the schema's existing lack of a `NOT NULL` constraint on that
  column.
- `projectExists(id)` → `boolean`.

### `POST /api/projects`

- Requires auth (consistent with "writes need an authenticated principal").
- Body: `{ id: string, title?: string }`. Missing `id` → `400`.
- Always responds `200 { project }` — this is an idempotent "ensure," not a
  strict create, so there is no `201`/`200` distinction between "just created"
  and "already existed."

### Write-route validation

`POST /provenance/:projectId` and `POST /brief/generate` both call
`projectsService.projectExists(projectId)` as their **first** substantive
check, after basic body-shape validation but before any expensive or
side-effecting work. Exact order in `brief.js`: `projectId` presence (400) →
`roughIdea` presence (400) → project-exists (404) → call
`watsonxService.generateBrief` (502 on failure) → log the event (500 on
failure). The project-exists check running before generation means a request
to a nonexistent project never wastes a generation call. In `provenance.js`:
`action` presence (400) → `content` type validation (400, from the prior
cycle) → project-exists (404) → write the event. On failure: `404 { error:
'project not found' }`.

---

## Data Flow

**Client bootstrap:** `Home.jsx`'s existing mount effect (which already fires
`getProvenance`/`verifyProvenance` for `activeProject.id` on load) also calls
`apiClient.ensureProject({ id: activeProject.id, title: activeProject.title })`.
Fire-and-forget, with a swallowed `.catch(() => {})` — consistent with Home's
existing treatment of its other mount-time calls. Since Home is the app's
default landing view, the project exists by the time a user could navigate to
Brief Builder and attempt a write.

**Write validation:** A write route resolves `projectId` from the URL param,
checks `projectsService.projectExists(projectId)`, and 404s before touching
`provenanceService` at all if the project is unknown.

**Reads are unaffected:** `GET /provenance/:id`, `/verify`, `/certificate` keep
their exact current behavior (empty ledger + 200 for an unknown project) — no
change, no new check. This is a deliberate asymmetry: referential integrity is
enforced for writes, not reads, matching the existing test
(`GET returns empty events and 0 pct for an unknown project`) which must keep
passing unmodified.

---

## Testing

**projectsService:**
- `ensureProject` creates a new project when absent, returns it with the
  provided `id`/`title` and a string `createdAt`.
- `ensureProject` called again with the same `id` but a *different* `title`
  returns the **original** title, not the new one (proves no-update
  semantics).
- `projectExists` is `true` after `ensureProject`, `false` for an id never
  ensured.

**projects route:**
- `POST /api/projects` 401s without a token.
- With a token and `{ id, title }` → `200` with the created project.
- Calling again with the same `id` → `200` with the original project
  (idempotent).
- Missing `id` → `400`.

**provenance route (regression + new):**
- `POST /:projectId` to a project that was never ensured → `404`.
- Every existing write-path test in `provenance.route.test.js` must first
  ensure its project (via the projects route or directly via
  `projectsService`) before its existing POST — this is the acknowledged
  migration cost of this cycle, contained to route-level tests only.

**brief route (regression + new):**
- `POST /generate` to a never-ensured project → `404`, and the mocked
  generator must NOT have been called (mirrors the existing "still returns
  400... without calling the service" test style already in that file).
- Every existing write-path test in `brief.route.test.js` and
  `integration.test.js` must first ensure its project.

**Untouched:** `provenanceService.test.js` and every hash-chain/signing/auth
test file — none of them go through the HTTP write routes, so none require
migration.

**Client:**
- `apiClient.ensureProject` sends the authenticated `POST /api/projects` call
  with the expected body and bearer header.
- `Home.test.jsx`'s existing apiClient mock gains `ensureProject`; a new or
  extended test confirms it's called with the active project's `id`/`title`
  on mount.

---

## Success Criteria

- A write to either protected endpoint against an unensured `project_id`
  fails with `404`, not a silent success.
- The demo's hardcoded project works end-to-end with zero UI change, because
  `Home.jsx` ensures it exists on every app load.
- No test outside the write-route/service layer touched by this cycle needs
  any change; the migration is contained exactly to the tests that exercise
  `POST /provenance/:id`, `POST /brief/generate`, and the cross-route
  integration test.
- The deferred DB-level FK constraint is documented as a real, verified-
  feasible option for a future hardening cycle, not silently dropped.
