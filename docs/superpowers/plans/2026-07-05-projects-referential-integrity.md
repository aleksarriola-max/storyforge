# Projects Referential Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the already-defined-but-unused `projects` table real: a write against a `project_id` that was never created now fails with 404, closing the last item from the original whole-codebase gap analysis.

**Architecture:** A new `projectsService` (mirroring the existing `provenanceService`/`signingService`/`authService` pattern) wraps the `projects` table with an idempotent `ensureProject` upsert and a `projectExists` check. A new `POST /api/projects` route exposes `ensureProject`. Both existing write routes (`POST /provenance/:id`, `POST /brief/generate`) gain a `projectExists` check before doing any real work. The client bootstraps its one hardcoded project by calling `ensureProject` from `Home.jsx`'s existing mount effect — no project-switcher UI.

**Tech Stack:** Node.js (ESM) + Express + `node:sqlite` + Vitest/Supertest (server); React + Vitest (client). No schema change (the `projects` table already exists), no new runtime dependency.

## Global Constraints

- `projectsService.ensureProject({ id, title })` is an idempotent upsert: if `id` already exists, returns that **existing** row unmodified (the provided `title` is ignored on a repeat call — no update semantics). Otherwise inserts `{ id, title: title ?? null, createdAt: new Date().toISOString() }` and returns it.
- `POST /api/projects` requires auth (same `requireAuth` middleware as the other write routes) and always responds `200 { project }` — never `201`, since "ensure" is idempotent, not a strict create.
- Write-route check order: in `brief.js`, `projectId` presence (400) → `roughIdea` presence (400) → project-exists (404) → generate (502 on failure) → log event (500 on failure). In `provenance.js`, `action` presence (400) → `content` type validation (400) → project-exists (404) → write the event. The project-exists check must run before any expensive/side-effecting work (in `brief.js`, before calling `watsonxService.generateBrief`).
- Reads (`GET /provenance/:id`, `/verify`, `/certificate`) are completely unaffected — no existence check, no behavior change. The existing test asserting 200 + empty ledger for an unknown project must keep passing unmodified.
- **No database-level foreign key constraint.** The check is application-level only, confined to the two write routes. Do not add `FOREIGN KEY` to `schema.sql` or a `PRAGMA foreign_keys` call anywhere in this plan — that would enforce integrity even for direct `provenanceService.addEvent()` calls, which dozens of existing unit tests use to bypass the HTTP layer, and is explicitly out of scope (documented as a future hardening cycle).
- All work is TDD: failing test first, watch it fail, minimal implementation, watch it pass, commit. Run the focused test while iterating; run the full server suite (`npx vitest run --root server`) once before each server-side commit, and the full client suite (`npm run test -w client`) once before the client commit.

---

### Task 1: projectsService

**Files:**
- Create: `server/services/projectsService.js`
- Test: `server/test/projectsService.test.js`

**Interfaces:**
- Produces: `createProjectsService(db)` → `{ getProject(id), ensureProject({id, title}), projectExists(id) }`. `getProject` returns `{ id, title, createdAt } | null`. `ensureProject` and `projectExists` behave exactly per the Global Constraints above.

- [ ] **Step 1: Write the failing test**

Create `server/test/projectsService.test.js`:

```js
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from '../db/db.js';
import { createProjectsService } from '../services/projectsService.js';

describe('projectsService', () => {
  let db, service;

  beforeEach(() => {
    db = createDb(':memory:');
    service = createProjectsService(db);
  });

  it('ensureProject creates a new project when absent', () => {
    const project = service.ensureProject({ id: 'p1', title: 'Meridian' });
    expect(project.id).toBe('p1');
    expect(project.title).toBe('Meridian');
    expect(project.createdAt).toBeTypeOf('string');
  });

  it('ensureProject returns the existing project unmodified on a repeat call with a different title', () => {
    const first = service.ensureProject({ id: 'p1', title: 'Original' });
    const second = service.ensureProject({ id: 'p1', title: 'Different' });
    expect(second).toEqual(first);
    expect(second.title).toBe('Original');
  });

  it('projectExists is true after ensureProject, false for an unensured id', () => {
    expect(service.projectExists('p1')).toBe(false);
    service.ensureProject({ id: 'p1', title: 'Meridian' });
    expect(service.projectExists('p1')).toBe(true);
    expect(service.projectExists('never-ensured')).toBe(false);
  });

  it('getProject returns null for an unknown id', () => {
    expect(service.getProject('nope')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/projectsService.test.js --root server`
Expected: FAIL — `../services/projectsService.js` does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `server/services/projectsService.js`:

```js
export function createProjectsService(db) {
  const insertStmt = db.prepare(
    'INSERT INTO projects (id, title, created_at) VALUES (@id, @title, @createdAt)'
  );
  const selectStmt = db.prepare(
    'SELECT id, title, created_at as createdAt FROM projects WHERE id = ?'
  );

  function getProject(id) {
    return selectStmt.get(id) ?? null;
  }

  // Idempotent upsert: returns the existing project unmodified if id already
  // exists (no update semantics), else creates and returns a new one.
  function ensureProject({ id, title }) {
    const existing = getProject(id);
    if (existing) return existing;
    const project = { id, title: title ?? null, createdAt: new Date().toISOString() };
    insertStmt.run(project);
    return project;
  }

  function projectExists(id) {
    return getProject(id) !== null;
  }

  return { getProject, ensureProject, projectExists };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/projectsService.test.js --root server`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add server/services/projectsService.js server/test/projectsService.test.js
git commit -m "feat(server): add projectsService with idempotent ensureProject"
```

---

### Task 2: `POST /api/projects` route + app wiring

**Files:**
- Create: `server/routes/projects.js`
- Test: `server/test/projects.route.test.js`
- Modify: `server/app.js`

**Interfaces:**
- Consumes: `createProjectsService` (Task 1), the existing `requireAuth` built in `app.js`.
- Produces: `createProjectsRouter({ projectsService, requireAuth })` → `POST /` (mounted at `/api/projects` in `app.js`). `createApp` now also builds a `projectsService` instance from `resolvedDb`, available for Task 3 to inject into the other two routers.

- [ ] **Step 1: Write the failing test**

Create `server/test/projects.route.test.js`:

```js
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';
import { DEV_TOKENS } from '../services/authService.js';

const BEARER = `Bearer ${DEV_TOKENS[0].token}`;

describe('POST /api/projects', () => {
  it('401s without a bearer token', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/projects').send({ id: 'p1' });
    expect(res.status).toBe(401);
  });

  it('creates and returns a project', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', BEARER)
      .send({ id: 'p1', title: 'Meridian' });
    expect(res.status).toBe(200);
    expect(res.body.project).toEqual({
      id: 'p1',
      title: 'Meridian',
      createdAt: expect.any(String),
    });
  });

  it('is idempotent: a repeat call returns the original project, ignoring a new title', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const first = await request(app)
      .post('/api/projects')
      .set('Authorization', BEARER)
      .send({ id: 'p1', title: 'Original' });
    const second = await request(app)
      .post('/api/projects')
      .set('Authorization', BEARER)
      .send({ id: 'p1', title: 'Different' });
    expect(second.status).toBe(200);
    expect(second.body.project).toEqual(first.body.project);
    expect(second.body.project.title).toBe('Original');
  });

  it('rejects a missing id with 400', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', BEARER)
      .send({ title: 'No id' });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/projects.route.test.js --root server`
Expected: FAIL — `POST /api/projects` doesn't exist yet, so every request gets the app's JSON 404 fallback (status 404, not 401/200/400 as expected).

- [ ] **Step 3: Write minimal implementation**

Create `server/routes/projects.js`:

```js
import { Router } from 'express';

export function createProjectsRouter({ projectsService, requireAuth }) {
  const router = Router();

  router.post('/', requireAuth, (req, res) => {
    const { id, title } = req.body || {};
    if (!id) {
      return res.status(400).json({ error: 'id is required' });
    }
    const project = projectsService.ensureProject({ id, title });
    res.status(200).json({ project });
  });

  return router;
}
```

In `server/app.js`, add the import below the existing imports:

```js
import { createProjectsService } from './services/projectsService.js';
import { createProjectsRouter } from './routes/projects.js';
```

Inside `createApp`, add the service construction right after `provenanceService` is built:

```js
  const provenanceService = createProvenanceService(resolvedDb);
  const projectsService = createProjectsService(resolvedDb);
```

Add the route mount alongside the existing two, right after the health check:

```js
  app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));
  app.use('/api/projects', createProjectsRouter({ projectsService, requireAuth }));
  app.use('/api/brief', createBriefRouter({ watsonxService, provenanceService, requireAuth }));
  app.use('/api/provenance', createProvenanceRouter({ provenanceService, signingService: resolvedSigning, requireAuth }));
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/projects.route.test.js --root server`
Expected: PASS (4 tests).

- [ ] **Step 5: Run the full server suite to confirm no regression**

Run: `npx vitest run --root server`
Expected: PASS — every existing test still green (Task 1/2 only added a new service and a new route; nothing existing was modified in a way that changes behavior yet — the write-route checks land in Task 3).

- [ ] **Step 6: Commit**

```bash
git add server/routes/projects.js server/test/projects.route.test.js server/app.js
git commit -m "feat(server): add POST /api/projects route"
```

---

### Task 3: Enforce project-exists on both write routes, migrate affected tests

This is the task that actually closes the referential-integrity gap. Because
adding the check simultaneously affects every existing test that POSTs to
`/api/provenance/:id` or `/api/brief/generate`, this task both adds the checks
and migrates every affected test in the same commit — the suite must be green
at the end, never left red for a later task.

**Files:**
- Modify: `server/routes/provenance.js`
- Modify: `server/routes/brief.js`
- Modify: `server/app.js`
- Modify (test): `server/test/provenance.route.test.js`
- Modify (test): `server/test/brief.route.test.js`
- Modify (test): `server/test/integration.test.js`

**Interfaces:**
- Consumes: `projectsService` (built in Task 2's `app.js` change).
- Produces: `createProvenanceRouter({ provenanceService, signingService, projectsService, requireAuth })` and `createBriefRouter({ watsonxService, provenanceService, projectsService, requireAuth })` — both gain a `projectsService` dependency and 404 when `projectsService.projectExists(projectId)` is false.

- [ ] **Step 1: Write the failing tests**

In `server/test/provenance.route.test.js`, replace the `postEvent` helper:

```js
function postEvent(app, projectId, body) {
  return request(app).post(`/api/provenance/${projectId}`).set('Authorization', BEARER).send(body);
}
```

with a version that ensures the project first (this single change fixes every existing test in the file that calls `postEvent`, since none of them currently create their project):

```js
async function postEvent(app, projectId, body) {
  await request(app).post('/api/projects').set('Authorization', BEARER).send({ id: projectId, title: 'Test Project' });
  return request(app).post(`/api/provenance/${projectId}`).set('Authorization', BEARER).send(body);
}
```

Then add this new test to the `describe('provenance routes', ...)` block, right after the existing `it('POST rejects a missing action', ...)` case:

```js
  it('POST 404s when the project has never been created', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/provenance/never-created')
      .set('Authorization', BEARER)
      .send({ action: 'edit' });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/project/i);
  });
```

In `server/test/brief.route.test.js`:

1. Add this new test inside `describe('POST /api/brief/generate', ...)`, right after the existing `it('returns 400 when roughIdea is missing', ...)` case:

```js
  it('returns 404 when the project has never been created', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId: 'never-created', roughIdea: 'idea' });
    expect(res.status).toBe(404);
  });
```

2. Update the existing `it('generates a brief and logs an ai provenance event', ...)` test to ensure its project first — add this line as the first statement inside the test, right after `const app = createApp({ db: createDb(':memory:') });`:

```js
    await request(app).post('/api/projects').set('Authorization', BEARER).send({ id: 'p1', title: 'Test' });
```

3. Update the `makeApp` helper in the `describe('brief router error mapping', ...)` block to accept and default a `projectsService` (all three tests in that block use `makeApp()` with no override, so this one change fixes all three — without it, the router would call `undefined.projectExists(...)` and throw):

```js
  function makeApp({ watsonxService, provenanceService, projectsService } = {}) {
    const app = express();
    app.use(express.json());
    app.use(
      '/api/brief',
      createBriefRouter({
        watsonxService: watsonxService || { generateBrief: async () => okBrief },
        provenanceService: provenanceService || { addEvent: () => ({ id: 'e1' }) },
        projectsService: projectsService || { projectExists: () => true },
        requireAuth: passThroughAuth,
      })
    );
    return app;
  }
```

In `server/test/integration.test.js`, add a project-ensure call to each test. For the first test (`persists the ai generation event...`), add this line right after `const projectId = 'proj-integration';`:

```js
    await request(app).post('/api/projects').set('Authorization', BEARER).send({ id: projectId });
```

For the second test (`reflects a mixed human/ai ledger...`), add this line right after `const projectId = 'proj-mixed';`:

```js
    await request(app).post('/api/projects').set('Authorization', BEARER).send({ id: projectId });
```

- [ ] **Step 2: Run the full server suite to verify the expected failures**

Run: `npx vitest run --root server`
Expected: FAIL — the two new 404 tests fail (routes don't check yet, so they succeed instead of 404ing); every other test that was just migrated to create its project first should still PASS at this point (the ensure-project calls are harmless no-ops against routes that don't yet require them) — confirming the test migration itself introduced no new failures, only the two new 404-expecting tests are red.

- [ ] **Step 3: Write minimal implementation**

In `server/routes/provenance.js`, change the factory signature:

```js
export function createProvenanceRouter({ provenanceService, signingService, requireAuth }) {
```

to:

```js
export function createProvenanceRouter({ provenanceService, signingService, projectsService, requireAuth }) {
```

and insert the project-exists check after the existing `action`/`content` validation, before the `contentLength`-stripping logic — this matches the Global Constraints' specified order (`action` presence → `content` type validation → project-exists → write):

```js
  router.post('/:projectId', requireAuth, (req, res) => {
    const { action, component, metadata, content } = req.body || {};
    if (!action) {
      return res.status(400).json({ error: 'action is required' });
    }
    if (content !== undefined && typeof content !== 'string') {
      return res.status(400).json({ error: 'content must be a string' });
    }
    if (!projectsService.projectExists(req.params.projectId)) {
      return res.status(404).json({ error: 'project not found' });
    }
    // Never trust a client-supplied contentLength — strip it unconditionally,
```

(The rest of the handler body — the `contentLength` stripping and `addEvent` call — is unchanged; only the new project-exists check is inserted right before the existing `// Never trust a client-supplied contentLength` comment block.)

In `server/routes/brief.js`, change the factory signature:

```js
export function createBriefRouter({ watsonxService, provenanceService, requireAuth }) {
```

to:

```js
export function createBriefRouter({ watsonxService, provenanceService, projectsService, requireAuth }) {
```

and add the check right after the `roughIdea` validation, before the generation call:

```js
    if (!roughIdea || !roughIdea.trim()) {
      return res.status(400).json({ error: 'roughIdea is required' });
    }
    if (!projectsService.projectExists(projectId)) {
      return res.status(404).json({ error: 'project not found' });
    }

    // Generation is a call to an external AI service. A failure here is an
```

In `server/app.js`, update the two write-router mounts to pass `projectsService`:

```js
  app.use('/api/brief', createBriefRouter({ watsonxService, provenanceService, projectsService, requireAuth }));
  app.use('/api/provenance', createProvenanceRouter({ provenanceService, signingService: resolvedSigning, projectsService, requireAuth }));
```

- [ ] **Step 4: Run the full server suite to verify it passes**

Run: `npx vitest run --root server`
Expected: PASS — every test green, including the two new 404 tests and every migrated test.

- [ ] **Step 5: Commit**

```bash
git add server/routes/provenance.js server/routes/brief.js server/app.js server/test/provenance.route.test.js server/test/brief.route.test.js server/test/integration.test.js
git commit -m "feat(server): 404 writes against a project that was never created"
```

---

### Task 4: Client bootstraps the active project

**Files:**
- Modify: `client/src/lib/apiClient.js`
- Modify: `client/src/lib/apiClient.test.js`
- Modify: `client/src/pages/Home.jsx`
- Modify: `client/src/pages/Home.test.jsx`

**Interfaces:**
- Consumes: `POST /api/projects` (Task 2/3).
- Produces: `apiClient.ensureProject({ id, title })` — authenticated, mirrors `generateBrief`'s auth header pattern. `Home.jsx` calls it on mount.

- [ ] **Step 1: Write the failing apiClient test**

In `client/src/lib/apiClient.test.js`, update the import to add `ensureProject`:

```js
import { generateBrief, getProvenance, verifyProvenance, getCertificate, ensureProject } from './apiClient.js';
```

Add this case inside `describe('apiClient', ...)`:

```js
  it('ensureProject sends an authenticated POST with id and title', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ project: { id: 'p1', title: 'T', createdAt: 'x' } }),
    });
    const result = await ensureProject({ id: 'p1', title: 'T' });
    expect(result.project.id).toBe('p1');
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe('/api/projects');
    expect(options.headers.Authorization).toMatch(/^Bearer .+/);
    expect(JSON.parse(options.body)).toEqual({ id: 'p1', title: 'T' });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/apiClient.test.js --root client`
Expected: FAIL — `ensureProject` is not exported.

- [ ] **Step 3: Implement ensureProject**

Append to `client/src/lib/apiClient.js`:

```js
export async function ensureProject({ id, title }) {
  const res = await fetch(`${BASE}/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH_TOKEN}` },
    body: JSON.stringify({ id, title }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to ensure project');
  return json;
}
```

- [ ] **Step 4: Run the apiClient test to verify it passes**

Run: `npx vitest run src/lib/apiClient.test.js --root client`
Expected: PASS.

- [ ] **Step 5: Write the failing Home tests**

Replace the entire contents of `client/src/pages/Home.test.jsx` with:

```jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import Home from './Home.jsx';
import { getProvenance, ensureProject } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
  ensureProject: vi.fn(),
}));

describe('Home', () => {
  beforeEach(() => {
    getProvenance.mockReset();
    ensureProject.mockReset();
    ensureProject.mockResolvedValue({ project: { id: 'meridian-2025-001', title: 'Meridian Brand Campaign', createdAt: 'x' } });
  });

  it('shows the active project title and human contribution percentage', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 72 });

    render(<Home />);

    expect(screen.getByText('Meridian Brand Campaign')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('home-pct')).toHaveTextContent('72% Human Contribution')
    );
  });

  it('renders normally and preserves state when provenance loading fails', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 40 });
    getProvenance.mockRejectedValue(new Error('network down'));

    render(<Home />);

    // Title renders regardless of the failing fetch.
    expect(screen.getByText('Meridian Brand Campaign')).toBeInTheDocument();
    // The rejected effect is swallowed: no crash, and the store value is left
    // intact rather than being overwritten or blanked.
    await waitFor(() =>
      expect(screen.getByTestId('home-pct')).toHaveTextContent('40% Human Contribution')
    );
  });

  it('ensures the active project exists on mount', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });

    render(<Home />);

    await waitFor(() =>
      expect(ensureProject).toHaveBeenCalledWith({
        id: 'meridian-2025-001',
        title: 'Meridian Brand Campaign',
      })
    );
  });

  it('renders normally even when ensureProject fails', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
    ensureProject.mockRejectedValue(new Error('network down'));

    render(<Home />);

    expect(screen.getByText('Meridian Brand Campaign')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('home-pct')).toHaveTextContent('0% Human Contribution'));
  });
});
```

- [ ] **Step 6: Run the Home tests to verify they fail**

Run: `npx vitest run src/pages/Home.test.jsx --root client`
Expected: FAIL — `ensureProject` is never called by the component yet.

- [ ] **Step 7: Implement the bootstrap call in Home.jsx**

Replace the entire contents of `client/src/pages/Home.jsx` with:

```jsx
import { useEffect } from 'react';
import { getProvenance, ensureProject } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

export default function Home() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { humanContributionPct, setProvenance } = useProvenanceStore();

  useEffect(() => {
    // Bootstrap: guarantee the active project exists server-side before any
    // write is attempted (e.g. from Brief Builder). Fire-and-forget, matching
    // the swallowed-catch pattern already used for the provenance fetch below.
    ensureProject({ id: activeProject.id, title: activeProject.title }).catch(() => {});
    getProvenance(activeProject.id)
      .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
      .catch(() => {});
  }, [activeProject.id, activeProject.title, setProvenance]);

  return (
    <div className="p-8">
      <h1 className="text-xl font-bold">{activeProject.title}</h1>
      <div data-testid="home-pct">{humanContributionPct}% Human Contribution</div>
    </div>
  );
}
```

- [ ] **Step 8: Run the full client suite to verify it passes**

Run: `npm run test -w client`
Expected: PASS — all client tests, including the new apiClient case and the two new/updated Home cases.

- [ ] **Step 9: Commit**

```bash
git add client/src/lib/apiClient.js client/src/lib/apiClient.test.js client/src/pages/Home.jsx client/src/pages/Home.test.jsx
git commit -m "feat(client): bootstrap the active project via ensureProject on Home mount"
```

---

## Final Verification

- [ ] Run the full monorepo suite: `npm test`. Expected: all server and client tests green.
- [ ] Manual smoke (optional): start server + client, open the app (lands on Home, which fires `ensureProject`), navigate to Brief Builder, generate a brief — it succeeds. Then `curl -XPOST` a provenance write against a project id that was never visited via the client (e.g. `random-unvisited-id`) with a valid dev token — confirm it 404s with `{"error":"project not found"}`.

## Notes for the Implementer

- **No schema change anywhere in this plan.** The `projects` table already exists exactly as needed; if you find yourself editing `schema.sql`, stop.
- **No FK constraint, no `PRAGMA foreign_keys`.** This is an application-level check only, deliberately confined to the two write routes — not `provenanceService.addEvent` itself.
- Keep the check order exactly as specified: it determines which existing tests need migration and which don't (tests that fail on an earlier check never reach the project-exists code, so they need no project to be ensured).
