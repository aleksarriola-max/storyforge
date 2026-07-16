# Task for IBM Bob: DB-Level Foreign Key Enforcement on provenance_events.project_id

## Context

StoryForge is a Node.js/Express + React app (npm workspaces: `server/`,
`client/`). The provenance ledger (`server/services/provenanceService.js`)
already enforces referential integrity at the **application layer**: both
write routes (`POST /api/provenance/:projectId`, `POST /api/brief/generate`)
check `projectsService.projectExists(projectId)` before writing and 404 if the
project was never created via `POST /api/projects`.

This was a deliberate scope decision, documented in
`docs/superpowers/specs/2026-07-05-projects-referential-integrity-design.md`
(see "Non-Goals" section): a real database-level `FOREIGN KEY` constraint was
verified feasible (`node:sqlite`'s `DatabaseSync` does enforce
`FOREIGN KEY` when `PRAGMA foreign_keys = ON` is set — already hand-tested)
but deferred, because enforcing it would also apply to direct
`provenanceService.addEvent()` calls, which many existing unit tests use to
bypass the HTTP layer entirely — adding the constraint without migrating
those tests would break them.

**Your task is to do that migration now**: add the real FK constraint and
update every test that needs it, so the whole suite passes with the
constraint actually enforced (not just documented).

## Files You'll Touch

- Modify: `server/db/schema.sql`
- Modify: `server/db/db.js`
- Modify: `server/test/provenanceService.test.js`
- Modify: `server/test/verifyCertificate.test.js`
- Do NOT touch: `server/routes/*.js`, `server/services/provenanceService.js`'s
  actual logic (only the DB layer and its test fallout change), any client
  file, or the application-level `projectExists` checks (those stay as
  defense-in-depth alongside the new DB-level constraint, not replaced by it).

## Step 1: Add the constraint

In `server/db/schema.sql`, the two tables are currently declared with
`provenance_events` first, `projects` second. **Reorder them** so `projects`
is declared first (SQLite allows forward references in `FOREIGN KEY` clauses,
but declaring the referenced table first is the safer, conventional order —
this exact order was hand-verified to work with `node:sqlite`). Add a
`FOREIGN KEY (project_id) REFERENCES projects(id)` clause to
`provenance_events`. The current file:

```sql
CREATE TABLE IF NOT EXISTS provenance_events (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT UNIQUE NOT NULL,
  project_id  TEXT NOT NULL,
  timestamp   TEXT NOT NULL,
  actor_type  TEXT NOT NULL CHECK(actor_type IN ('human', 'ai', 'system')),
  actor_id    TEXT,
  action      TEXT NOT NULL,
  component   TEXT,
  metadata    TEXT,
  prev_hash   TEXT,
  entry_hash  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  title       TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);
```

should become:

```sql
CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  title       TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS provenance_events (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT UNIQUE NOT NULL,
  project_id  TEXT NOT NULL,
  timestamp   TEXT NOT NULL,
  actor_type  TEXT NOT NULL CHECK(actor_type IN ('human', 'ai', 'system')),
  actor_id    TEXT,
  action      TEXT NOT NULL,
  component   TEXT,
  metadata    TEXT,
  prev_hash   TEXT,
  entry_hash  TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);
```

In `server/db/db.js`, the constraint above does nothing unless SQLite is told
to enforce foreign keys (this is off by default). Current file:

```js
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');
const __dirname = dirname(fileURLToPath(import.meta.url));

export function createDb(path = ':memory:') {
  const db = new DatabaseSync(path);
  const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf-8');
  db.exec(schema);
  return db;
}
```

Add `db.exec('PRAGMA foreign_keys = ON');` immediately after the
`DatabaseSync` is constructed, before the schema runs:

```js
export function createDb(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf-8');
  db.exec(schema);
  return db;
}
```

## Step 2: Run the suite, see it break as expected

Run `npx vitest run --root server` from the repo root. You should see
failures in `server/test/provenanceService.test.js` and
`server/test/verifyCertificate.test.js` — every test that calls
`provenanceService.addEvent({ projectId: '...' , ... })` for a project id
that was never inserted into the `projects` table will now throw
`FOREIGN KEY constraint failed`. This is expected — that's the constraint
working. Every other test file should still pass (the write ROUTES already
call `projectsService.ensureProject`/enforce existence at the app layer, so
their tests already create real projects).

## Step 3: Migrate provenanceService.test.js

This file's `beforeEach` currently creates `db` and `service` only:

```js
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from '../db/db.js';
import { createProvenanceService } from '../services/provenanceService.js';
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';
import { verifyCertificate } from '../services/verifyCertificate.js';

describe('provenanceService', () => {
  let db, service;

  beforeEach(() => {
    db = createDb(':memory:');
    service = createProvenanceService(db);
  });
```

Add a `projectsService` import and instance:

```js
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from '../db/db.js';
import { createProvenanceService } from '../services/provenanceService.js';
import { createProjectsService } from '../services/projectsService.js';
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';
import { verifyCertificate } from '../services/verifyCertificate.js';

describe('provenanceService', () => {
  let db, service, projects;

  beforeEach(() => {
    db = createDb(':memory:');
    service = createProvenanceService(db);
    projects = createProjectsService(db);
  });
```

Then, for **every distinct `projectId` string used anywhere in this file's
`addEvent` calls**, add a `projects.ensureProject({ id: '<that id>' })` call
as the first line of the test that first uses it. The distinct ids currently
in this file are: `p1`, `p2`, `chain`, `chain2`, `proj-a`, `proj-b`, `ok`,
`none` (this one is a `verifyChain`/`humanContributionPct` call on a project
that's *never* created — it must stay uncreated, since those specific tests
are asserting the *empty/unknown-project* behavior, which is unaffected by
this migration; do not add an ensureProject call for `none`), `mut`, `del`,
`reorder`, `h`, `p3`, `cert`.

Worked example — this test:

```js
  it('addEvent stores and returns an event with generated id and timestamp', () => {
    const event = service.addEvent({ projectId: 'p1', actorType: 'human', action: 'create' });
    expect(event.id).toBeTypeOf('string');
    expect(event.projectId).toBe('p1');
    expect(event.timestamp).toBeTypeOf('string');
  });
```

becomes:

```js
  it('addEvent stores and returns an event with generated id and timestamp', () => {
    projects.ensureProject({ id: 'p1' });
    const event = service.addEvent({ projectId: 'p1', actorType: 'human', action: 'create' });
    expect(event.id).toBeTypeOf('string');
    expect(event.projectId).toBe('p1');
    expect(event.timestamp).toBeTypeOf('string');
  });
```

And a test using two ids (the chaining test):

```js
  it('chains events: first event has null prevHash, next links to it', () => {
    const first = service.addEvent({ projectId: 'chain', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'chain', actorType: 'ai', action: 'b' });
```

becomes (only ONE `ensureProject` call needed — both events use the same
`'chain'` id):

```js
  it('chains events: first event has null prevHash, next links to it', () => {
    projects.ensureProject({ id: 'chain' });
    const first = service.addEvent({ projectId: 'chain', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'chain', actorType: 'ai', action: 'b' });
```

The `'starts an independent chain per project'` test uses **two different**
ids (`proj-a` and `proj-b`) and needs **two** `ensureProject` calls, one per
id, before their respective `addEvent` calls.

Apply this same pattern to every remaining test in the file that calls
`addEvent`. Leave the `'computeHumanContributionPct returns 0 when there are
no events'` test (uses `'empty-project'`) and the `'verifyChain treats an
empty project as valid'` test (uses `'none'`) **unchanged** — they
specifically test behavior for a project with zero events, not a
never-created project id colliding with the new FK; verify after your change
whether they still pass as-is (they call `getEvents`/`verifyChain`/
`computeHumanContributionPct`, which are read paths with no FK involved, so
they should be unaffected — but confirm by running them).

## Step 4: Migrate verifyCertificate.test.js

This file has a `makeCertificate()` helper that calls
`createProvenanceService(createDb(':memory:'))` and then `service.addEvent`
with `projectId: 'p'` twice. Add a `createProjectsService` call and
`ensureProject({ id: 'p' })` inside that helper, before the `addEvent` calls,
so every test built from it (including the mutate/tamper variants) has a
valid project underneath it. There's also a separate inline certificate
object built directly (not via `makeCertificate()`) in the
`'accepts an empty-project certificate'` test — that one has `events: []`
and never calls `addEvent`, so it needs no change.

## Step 5: Verify

Run `npx vitest run --root server` again. Every test must pass — the FK
constraint should now be actually enforced (verify this by temporarily
commenting out one `ensureProject` call and confirming its test fails with a
`FOREIGN KEY constraint failed` error, then uncomment it and confirm the
suite is green again; this proves the constraint is real, not silently
inert).

Also run the full monorepo suite once from the repo root: `npm test` — the
client suite (`client/` workspace) is untouched by this task and should be
unaffected; confirm it's still green too.

## Definition of Done

- `server/db/schema.sql`: `projects` declared before `provenance_events`;
  `provenance_events` has a `FOREIGN KEY (project_id) REFERENCES
  projects(id)` clause.
- `server/db/db.js`: `PRAGMA foreign_keys = ON` executed on every new
  connection, before the schema runs.
- `npx vitest run --root server` — 100% pass, same test count as before
  (94 tests) or higher if you added any, zero regressions.
- `npm test` from the repo root — full monorepo suite green.
- You've manually confirmed (per Step 5) that removing one `ensureProject`
  call causes a real, visible test failure — proving the constraint is
  actually enforced, not just present in the schema file unused.

## Commit

Once everything is green, commit with:

```
git add server/db/schema.sql server/db/db.js server/test/provenanceService.test.js server/test/verifyCertificate.test.js
git commit -m "feat(server): enforce project_id as a real foreign key at the DB layer

Adds PRAGMA foreign_keys = ON and a FOREIGN KEY constraint on
provenance_events.project_id, on top of the existing application-level
projectExists check (kept as defense-in-depth, not replaced). Migrates
every unit test that calls provenanceService.addEvent directly to first
ensure its project exists, since those tests bypass the HTTP-layer check.

This was deliberately deferred in the projects-referential-integrity cycle
(see docs/superpowers/specs/2026-07-05-projects-referential-integrity-design.md,
Non-Goals) specifically because of this migration cost; this closes that
documented gap.

Built with IBM Bob."
```
