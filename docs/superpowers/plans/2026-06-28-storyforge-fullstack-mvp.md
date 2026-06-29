# StoryForge Full-Stack MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up a real (non-prototype) StoryForge vertical slice — Express + SQLite backend with a mocked IBM watsonx.ai service, wired to a real React + Zustand frontend — covering Home, Brief Builder, and the Provenance Ledger end-to-end.

**Architecture:** npm-workspaces monorepo with two packages, `server/` (Express REST API, `node:sqlite` provenance store — Node's built-in module, no native dependency, mocked Granite service behind the same interface the real `@ibm-cloud/watsonx-ai` wrapper will use) and `client/` (Vite + React + Tailwind + Zustand, talking to the API through a thin `apiClient`). Every AI generation call writes a provenance event; the ledger and human-contribution percentage are computed from real stored data, not hardcoded demo numbers like the standalone prototype.

**Tech Stack:** Node.js (ESM) + Express 4 + `node:sqlite` (built-in, no native dependency) + Vitest + Supertest on the server; Vite + React 18 + Zustand + Tailwind CSS + Vitest + Testing Library on the client.

## Global Constraints

- Backend is Node.js + Express, per `ARCHITECTURE.md`'s stack table.
- AI engine integration point is IBM watsonx.ai Granite (`ibm/granite-13b-instruct-v2`). In this milestone `watsonxService.generateBrief(roughIdea, context)` is **mocked** — no live network calls — but its signature and return shape must match what the real SDK wrapper in `ARCHITECTURE.md` produces, so swapping in real credentials later is a single-file change with no caller changes.
- Provenance storage is SQLite for dev (per `ARCHITECTURE_DECISIONS.md` ADR-004), as an append-only `provenance_events` table.
- Every AI generation writes a provenance event with `actor_type: 'ai'`; every human-originated event written via the API must declare `actor_type: 'human' | 'ai' | 'system'` — the provenance POST route rejects anything else with 400.
- Frontend is React + Vite, with Zustand for state and Tailwind CSS for styling, per `ARCHITECTURE.md`.
- One test runner across the whole monorepo: Vitest (server uses Supertest on top of it; client uses Testing Library on top of it).
- No real network calls to IBM watsonx anywhere in this milestone.

---

## File Structure

```
storyforge/
├── package.json                          # npm workspaces root
├── .gitignore
├── README.md
├── server/
│   ├── package.json
│   ├── .env.example
│   ├── index.js                          # listener, owns the real/file-backed db
│   ├── app.js                            # createApp() factory — what tests import
│   ├── db/
│   │   ├── schema.sql
│   │   └── db.js                         # createDb(path) factory
│   ├── services/
│   │   ├── provenanceService.js          # createProvenanceService(db)
│   │   └── watsonxService.js             # mocked generateBrief()
│   ├── routes/
│   │   ├── brief.js                      # createBriefRouter()
│   │   └── provenance.js                 # createProvenanceRouter()
│   └── test/
│       ├── health.test.js
│       ├── db.test.js
│       ├── provenanceService.test.js
│       ├── watsonxService.test.js
│       ├── brief.route.test.js
│       └── provenance.route.test.js
└── client/
    ├── package.json
    ├── vite.config.js
    ├── postcss.config.js
    ├── tailwind.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        ├── index.css
        ├── App.jsx
        ├── App.test.jsx
        ├── test/setup.js
        ├── lib/
        │   ├── apiClient.js
        │   └── apiClient.test.js
        ├── store/
        │   ├── projectStore.js
        │   ├── provenanceStore.js
        │   └── provenanceStore.test.js
        └── pages/
            ├── Home.jsx
            ├── Home.test.jsx
            ├── BriefBuilder.jsx
            ├── BriefBuilder.test.jsx
            ├── ProvenanceLedger.jsx
            └── ProvenanceLedger.test.jsx
```

---

### Task 1: Root workspace + git scaffold

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `README.md`

**Interfaces:**
- Produces: npm workspaces `server` and `client` that later tasks populate.

- [ ] **Step 1: Write the root files**

`package.json`:
```json
{
  "name": "storyforge",
  "private": true,
  "version": "0.1.0",
  "workspaces": ["server", "client"],
  "scripts": {
    "dev:server": "npm run dev -w server",
    "dev:client": "npm run dev -w client",
    "test": "npm run test -w server && npm run test -w client"
  }
}
```

`.gitignore`:
```
node_modules/
dist/
*.db
.env
.DS_Store
```

`README.md`:
```markdown
# StoryForge

Creative production operating system — real full-stack vertical slice.
See `docs/superpowers/plans/2026-06-28-storyforge-fullstack-mvp.md` for the build plan.
```

- [ ] **Step 2: Commit**

```bash
git add package.json .gitignore README.md docs
git commit -m "chore: scaffold npm workspaces root"
```

---

### Task 2: Server scaffold — Express health check

**Files:**
- Create: `server/package.json`
- Create: `server/app.js`
- Create: `server/index.js`
- Test: `server/test/health.test.js`

**Interfaces:**
- Produces: `createApp()` from `server/app.js` — an Express app factory with no required args, used by every later route test via Supertest.

- [ ] **Step 1: Write `server/package.json`**

```json
{
  "name": "storyforge-server",
  "private": true,
  "type": "module",
  "version": "0.1.0",
  "scripts": {
    "dev": "node index.js",
    "test": "vitest run"
  },
  "dependencies": {
    "express": "^4.19.2"
  },
  "devDependencies": {
    "vitest": "^2.1.1",
    "supertest": "^7.0.0"
  }
}
```

Note: SQLite access uses Node's built-in `node:sqlite` module (Task 3) — no `better-sqlite3` native dependency, no native build step, nothing to add here for it.

- [ ] **Step 2: Install dependencies**

Run (from repo root): `npm install`
Expected: exits 0; `server/node_modules` exists; `node_modules/.bin/vitest` exists at the workspace root.

- [ ] **Step 3: Write the failing test**

`server/test/health.test.js`:
```js
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

describe('GET /api/health', () => {
  it('returns ok status', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `npm run test -w server`
Expected: FAIL — `server/app.js` does not exist yet.

- [ ] **Step 5: Write `server/app.js` and `server/index.js`**

`server/app.js`:
```js
import express from 'express';

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));

  return app;
}
```

`server/index.js`:
```js
import { createApp } from './app.js';

const PORT = process.env.PORT || 3001;
const app = createApp();

app.listen(PORT, () => {
  console.log(`StoryForge server listening on http://localhost:${PORT}`);
});
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm run test -w server`
Expected: PASS — 1 test passed.

- [ ] **Step 7: Commit**

```bash
git add server/package.json server/app.js server/index.js server/test/health.test.js package-lock.json
git commit -m "feat(server): scaffold Express app with health check"
```

---

### Task 3: SQLite provenance DB layer

**Files:**
- Create: `server/db/schema.sql`
- Create: `server/db/db.js`
- Test: `server/test/db.test.js`

**Interfaces:**
- Produces: `createDb(path = ':memory:')` from `server/db/db.js`, returning a ready-to-query `node:sqlite` `DatabaseSync` instance with `provenance_events` and `projects` tables already created. `DatabaseSync` exposes the same `.exec(sql)` / `.prepare(sql)` / `.run(params)` / `.all(params)` / `.get(params)` shape used throughout this plan, including named `@param` binding — no native dependency, ships with Node.

- [ ] **Step 1: Write the failing test**

`server/test/db.test.js`:
```js
import { describe, it, expect } from 'vitest';
import { createDb } from '../db/db.js';

describe('createDb', () => {
  it('creates provenance_events and projects tables', () => {
    const db = createDb(':memory:');
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => r.name);
    expect(tables).toContain('provenance_events');
    expect(tables).toContain('projects');
  });

  it('allows inserting and reading a provenance event row', () => {
    const db = createDb(':memory:');
    db.prepare(
      `INSERT INTO provenance_events (id, project_id, timestamp, actor_type, action)
       VALUES (?, ?, ?, ?, ?)`
    ).run('evt-1', 'proj-1', new Date().toISOString(), 'human', 'create');
    const row = db.prepare('SELECT * FROM provenance_events WHERE id = ?').get('evt-1');
    expect(row.project_id).toBe('proj-1');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -w server`
Expected: FAIL — `server/db/db.js` does not exist.

- [ ] **Step 3: Write `server/db/schema.sql`**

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
  metadata    TEXT
);

CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  title       TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);
```

Note: this is a deliberate simplification of the `before_hash`/`after_hash`/`diff` columns in `ARCHITECTURE.md`'s full schema — those can be added in a later migration without breaking `provenanceService`'s interface.

- [ ] **Step 4: Write `server/db/db.js`**

```js
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Vite/Vitest's resolver strips the `node:` prefix on a plain
// `import { DatabaseSync } from 'node:sqlite'` and fails to resolve the
// bare specifier "sqlite". createRequire bypasses Vite's resolution
// entirely for this one built-in.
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

Note: `node:sqlite` is a Node.js built-in (stable as of the Node version this project targets) — no package to install, no native build toolchain required. Rows it returns are plain enough to spread (`{ ...row }`), `JSON.stringify`, and access by property exactly like `better-sqlite3` rows.

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -w server`
Expected: PASS — 3 tests passed (health + 2 db tests).

- [ ] **Step 6: Commit**

```bash
git add server/db server/test/db.test.js
git commit -m "feat(server): add SQLite provenance schema and db factory"
```

---

### Task 4: provenanceService

**Files:**
- Create: `server/services/provenanceService.js`
- Test: `server/test/provenanceService.test.js`

**Interfaces:**
- Consumes: a `node:sqlite` `DatabaseSync` from `createDb()` (Task 3).
- Produces: `createProvenanceService(db)` returning `{ addEvent({ projectId, actorType, actorId, action, component, metadata }), getEvents(projectId), computeHumanContributionPct(projectId) }`. `addEvent` returns the stored event object with `metadata` as a parsed object (not a JSON string). `getEvents` returns events ordered by insertion order. Later tasks (routes) call these three functions directly.

- [ ] **Step 1: Write the failing tests**

`server/test/provenanceService.test.js`:
```js
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from '../db/db.js';
import { createProvenanceService } from '../services/provenanceService.js';

describe('provenanceService', () => {
  let db, service;

  beforeEach(() => {
    db = createDb(':memory:');
    service = createProvenanceService(db);
  });

  it('addEvent stores and returns an event with generated id and timestamp', () => {
    const event = service.addEvent({ projectId: 'p1', actorType: 'human', action: 'create' });
    expect(event.id).toBeTypeOf('string');
    expect(event.projectId).toBe('p1');
    expect(event.timestamp).toBeTypeOf('string');
  });

  it('getEvents returns events for a project in insertion order', () => {
    service.addEvent({ projectId: 'p1', actorType: 'human', action: 'first' });
    service.addEvent({ projectId: 'p1', actorType: 'ai', action: 'second' });
    const events = service.getEvents('p1');
    expect(events.map((e) => e.action)).toEqual(['first', 'second']);
  });

  it('computeHumanContributionPct returns 0 when there are no events', () => {
    expect(service.computeHumanContributionPct('empty-project')).toBe(0);
  });

  it('computeHumanContributionPct computes the percentage of human events', () => {
    service.addEvent({ projectId: 'p2', actorType: 'human', action: 'a' });
    service.addEvent({ projectId: 'p2', actorType: 'human', action: 'b' });
    service.addEvent({ projectId: 'p2', actorType: 'ai', action: 'c' });
    service.addEvent({ projectId: 'p2', actorType: 'ai', action: 'd' });
    expect(service.computeHumanContributionPct('p2')).toBe(50);
  });

  it('round-trips metadata as a parsed object', () => {
    const event = service.addEvent({
      projectId: 'p3',
      actorType: 'ai',
      action: 'generate',
      metadata: { model: 'x', tokens: 10 },
    });
    expect(event.metadata).toEqual({ model: 'x', tokens: 10 });
    const [stored] = service.getEvents('p3');
    expect(stored.metadata).toEqual({ model: 'x', tokens: 10 });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -w server`
Expected: FAIL — `server/services/provenanceService.js` does not exist.

- [ ] **Step 3: Write `server/services/provenanceService.js`**

```js
import { randomUUID } from 'node:crypto';

export function createProvenanceService(db) {
  const insertStmt = db.prepare(`
    INSERT INTO provenance_events (id, project_id, timestamp, actor_type, actor_id, action, component, metadata)
    VALUES (@id, @projectId, @timestamp, @actorType, @actorId, @action, @component, @metadata)
  `);

  const selectStmt = db.prepare(`
    SELECT id, project_id as projectId, timestamp, actor_type as actorType,
           actor_id as actorId, action, component, metadata
    FROM provenance_events
    WHERE project_id = ?
    ORDER BY seq ASC
  `);

  function addEvent({ projectId, actorType, actorId = null, action, component = null, metadata = {} }) {
    const event = {
      id: randomUUID(),
      projectId,
      timestamp: new Date().toISOString(),
      actorType,
      actorId,
      action,
      component,
      metadata,
    };
    insertStmt.run({ ...event, metadata: JSON.stringify(metadata) });
    return event;
  }

  function getEvents(projectId) {
    return selectStmt.all(projectId).map((row) => ({
      ...row,
      metadata: row.metadata ? JSON.parse(row.metadata) : {},
    }));
  }

  function computeHumanContributionPct(projectId) {
    const events = getEvents(projectId);
    if (events.length === 0) return 0;
    const humanCount = events.filter((e) => e.actorType === 'human').length;
    return Math.round((humanCount / events.length) * 100);
  }

  return { addEvent, getEvents, computeHumanContributionPct };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test -w server`
Expected: PASS — 8 tests passed total.

- [ ] **Step 5: Commit**

```bash
git add server/services/provenanceService.js server/test/provenanceService.test.js
git commit -m "feat(server): add provenanceService with contribution percentage"
```

---

### Task 5: watsonxService (mocked Granite)

**Files:**
- Create: `server/services/watsonxService.js`
- Test: `server/test/watsonxService.test.js`

**Interfaces:**
- Produces: `generateBrief(roughIdea, context = {})` (async), resolving to `{ title, audience, medium, tone, emotionalTarget, constraints, deliverables, originality_notes, risk_flags, _meta: { model, temperature, tokens, mocked: true } }`. Rejects with `Error('roughIdea is required')` when `roughIdea` is empty/whitespace. The route layer (Task 6) depends on this exact rejection message and the `_meta.model` field.

- [ ] **Step 1: Write the failing tests**

`server/test/watsonxService.test.js`:
```js
import { describe, it, expect } from 'vitest';
import { generateBrief } from '../services/watsonxService.js';

describe('watsonxService.generateBrief', () => {
  it('throws when roughIdea is empty', async () => {
    await expect(generateBrief('')).rejects.toThrow('roughIdea is required');
  });

  it('returns a structured brief including the requested medium and client', async () => {
    const brief = await generateBrief('A sustainable outdoor gear campaign', {
      medium: 'Video / Film',
      client: 'Meridian',
    });
    expect(brief.medium).toBe('Video / Film');
    expect(brief.title).toContain('Meridian');
    expect(brief.deliverables.length).toBeGreaterThan(0);
    expect(brief._meta.model).toBe('ibm/granite-13b-instruct-v2');
    expect(brief._meta.mocked).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -w server`
Expected: FAIL — `server/services/watsonxService.js` does not exist.

- [ ] **Step 3: Write `server/services/watsonxService.js`**

```js
export async function generateBrief(roughIdea, context = {}) {
  if (!roughIdea || !roughIdea.trim()) {
    throw new Error('roughIdea is required');
  }

  const medium = context.medium || 'Brand Campaign';
  const client = context.client || 'Unnamed Client';

  return {
    title: `${client} — Creative Brief`,
    audience: 'Derived from rough idea (mocked Granite inference)',
    medium,
    tone: 'Honest, grounded, confident',
    emotionalTarget: 'Earned trust',
    constraints: ['Avoid generic category tropes', 'No unverified claims'],
    deliverables: [`${medium} hero asset`, 'Supporting copy deck'],
    originality_notes: `Generated from: "${roughIdea.slice(0, 80)}"`,
    risk_flags: [],
    _meta: {
      model: 'ibm/granite-13b-instruct-v2',
      temperature: 0.6,
      tokens: Math.min(800, roughIdea.length * 4 + 200),
      mocked: true,
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test -w server`
Expected: PASS — 10 tests passed total.

- [ ] **Step 5: Commit**

```bash
git add server/services/watsonxService.js server/test/watsonxService.test.js
git commit -m "feat(server): add mocked watsonxService.generateBrief"
```

---

### Task 6: Brief route, wired into the app

**Files:**
- Create: `server/routes/brief.js`
- Modify: `server/app.js`
- Modify: `server/index.js`
- Create: `server/.env.example`
- Test: `server/test/brief.route.test.js`

**Interfaces:**
- Consumes: `watsonxService.generateBrief` (Task 5), `provenanceService.addEvent` (Task 4), `createDb` (Task 3).
- Produces: `createApp({ db } = {})` — now accepts an optional `db` (a `node:sqlite` `DatabaseSync` instance) so tests can inject `createDb(':memory:')`; when omitted, defaults to a fresh in-memory db. Mounts `POST /api/brief/generate`.

- [ ] **Step 1: Write the failing tests**

`server/test/brief.route.test.js`:
```js
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';

describe('POST /api/brief/generate', () => {
  it('returns 400 when projectId is missing', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/brief/generate').send({ roughIdea: 'idea' });
    expect(res.status).toBe(400);
  });

  it('returns 400 when roughIdea is missing', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/roughIdea/);
  });

  it('generates a brief and logs an ai provenance event', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .send({
        projectId: 'p1',
        roughIdea: 'A sustainable outdoor gear campaign',
        medium: 'Brand Campaign',
        client: 'Meridian',
      });
    expect(res.status).toBe(200);
    expect(res.body.brief.medium).toBe('Brand Campaign');
    expect(res.body.event.actorType).toBe('ai');
    expect(res.body.event.component).toBe('brief');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -w server`
Expected: FAIL — `server/routes/brief.js` does not exist and `createApp` does not accept `{ db }` yet.

- [ ] **Step 3: Write `server/routes/brief.js`**

```js
import { Router } from 'express';

export function createBriefRouter({ watsonxService, provenanceService }) {
  const router = Router();

  router.post('/generate', async (req, res) => {
    const { projectId, roughIdea, medium, client } = req.body || {};
    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }

    try {
      const brief = await watsonxService.generateBrief(roughIdea, { medium, client });
      const event = provenanceService.addEvent({
        projectId,
        actorType: 'ai',
        actorId: brief._meta.model,
        action: 'generate',
        component: 'brief',
        metadata: {
          model: brief._meta.model,
          temperature: brief._meta.temperature,
          tokens: brief._meta.tokens,
        },
      });
      res.status(200).json({ brief, event });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  return router;
}
```

- [ ] **Step 4: Modify `server/app.js`**

```js
import express from 'express';
import { createDb } from './db/db.js';
import { createProvenanceService } from './services/provenanceService.js';
import * as watsonxService from './services/watsonxService.js';
import { createBriefRouter } from './routes/brief.js';

export function createApp({ db } = {}) {
  const resolvedDb = db || createDb();
  const provenanceService = createProvenanceService(resolvedDb);

  const app = express();
  app.use(express.json());

  app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));
  app.use('/api/brief', createBriefRouter({ watsonxService, provenanceService }));

  return app;
}
```

- [ ] **Step 5: Modify `server/index.js`**

```js
import { createApp } from './app.js';
import { createDb } from './db/db.js';

const PORT = process.env.PORT || 3001;
const DATABASE_URL = process.env.DATABASE_URL || './storyforge.db';

const db = createDb(DATABASE_URL);
const app = createApp({ db });

app.listen(PORT, () => {
  console.log(`StoryForge server listening on http://localhost:${PORT}`);
});
```

- [ ] **Step 6: Write `server/.env.example`**

```
PORT=3001
DATABASE_URL=./storyforge.db
```

- [ ] **Step 7: Run tests to verify they pass**

Run: `npm run test -w server`
Expected: PASS — 13 tests passed total (existing health test still passes since `createApp()` with no args still defaults `db` to a fresh in-memory instance).

- [ ] **Step 8: Commit**

```bash
git add server/routes/brief.js server/app.js server/index.js server/.env.example server/test/brief.route.test.js
git commit -m "feat(server): add brief generation route with provenance logging"
```

---

### Task 7: Provenance routes

**Files:**
- Create: `server/routes/provenance.js`
- Modify: `server/app.js`
- Test: `server/test/provenance.route.test.js`

**Interfaces:**
- Consumes: `provenanceService.getEvents`, `provenanceService.computeHumanContributionPct`, `provenanceService.addEvent` (Task 4).
- Produces: `GET /api/provenance/:projectId` → `{ events, humanContributionPct }`; `POST /api/provenance/:projectId` → `{ event }` (201) or `{ error }` (400). The client's `apiClient.getProvenance` (Task 9) depends on this exact response shape.

- [ ] **Step 1: Write the failing tests**

`server/test/provenance.route.test.js`:
```js
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';

describe('provenance routes', () => {
  it('GET returns empty events and 0 pct for an unknown project', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).get('/api/provenance/unknown-project');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events: [], humanContributionPct: 0 });
  });

  it('POST rejects an invalid actorType', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/provenance/p1').send({ actorType: 'robot', action: 'do' });
    expect(res.status).toBe(400);
  });

  it('POST then GET reflects the logged event and contribution pct', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app)
      .post('/api/provenance/p1')
      .send({ actorType: 'human', action: 'edit', component: 'brief' });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.humanContributionPct).toBe(100);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -w server`
Expected: FAIL — `server/routes/provenance.js` does not exist; `/api/provenance` is not mounted.

- [ ] **Step 3: Write `server/routes/provenance.js`**

```js
import { Router } from 'express';

const VALID_ACTOR_TYPES = ['human', 'ai', 'system'];

export function createProvenanceRouter({ provenanceService }) {
  const router = Router();

  router.get('/:projectId', (req, res) => {
    const events = provenanceService.getEvents(req.params.projectId);
    const humanContributionPct = provenanceService.computeHumanContributionPct(req.params.projectId);
    res.status(200).json({ events, humanContributionPct });
  });

  router.post('/:projectId', (req, res) => {
    const { actorType, actorId, action, component, metadata } = req.body || {};
    if (!VALID_ACTOR_TYPES.includes(actorType)) {
      return res.status(400).json({ error: `actorType must be one of ${VALID_ACTOR_TYPES.join(', ')}` });
    }
    if (!action) {
      return res.status(400).json({ error: 'action is required' });
    }
    const event = provenanceService.addEvent({
      projectId: req.params.projectId,
      actorType,
      actorId,
      action,
      component,
      metadata,
    });
    res.status(201).json({ event });
  });

  return router;
}
```

- [ ] **Step 4: Modify `server/app.js`**

```js
import express from 'express';
import { createDb } from './db/db.js';
import { createProvenanceService } from './services/provenanceService.js';
import * as watsonxService from './services/watsonxService.js';
import { createBriefRouter } from './routes/brief.js';
import { createProvenanceRouter } from './routes/provenance.js';

export function createApp({ db } = {}) {
  const resolvedDb = db || createDb();
  const provenanceService = createProvenanceService(resolvedDb);

  const app = express();
  app.use(express.json());

  app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));
  app.use('/api/brief', createBriefRouter({ watsonxService, provenanceService }));
  app.use('/api/provenance', createProvenanceRouter({ provenanceService }));

  return app;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm run test -w server`
Expected: PASS — 16 tests passed total. This completes the server.

- [ ] **Step 6: Commit**

```bash
git add server/routes/provenance.js server/app.js server/test/provenance.route.test.js
git commit -m "feat(server): add provenance ledger routes"
```

---

### Task 8: Client scaffold — Vite + React + Tailwind shell

**Files:**
- Create: `client/package.json`
- Create: `client/vite.config.js`
- Create: `client/postcss.config.js`
- Create: `client/tailwind.config.js`
- Create: `client/index.html`
- Create: `client/src/main.jsx`
- Create: `client/src/index.css`
- Create: `client/src/App.jsx`
- Create: `client/src/test/setup.js`
- Test: `client/src/App.test.jsx`

**Interfaces:**
- Produces: a renderable `App` component (placeholder for now) and a working Vitest + Testing Library setup that every later client task reuses.

- [ ] **Step 1: Write `client/package.json`**

```json
{
  "name": "storyforge-client",
  "private": true,
  "type": "module",
  "version": "0.1.0",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest run"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "zustand": "^4.5.5"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.1",
    "vite": "^5.4.8",
    "vitest": "^2.1.1",
    "jsdom": "^25.0.1",
    "@testing-library/react": "^16.0.1",
    "@testing-library/jest-dom": "^6.5.0",
    "tailwindcss": "^3.4.13",
    "postcss": "^8.4.47",
    "autoprefixer": "^10.4.20"
  }
}
```

- [ ] **Step 2: Write the Vite/Tailwind config and HTML shell**

`client/vite.config.js`:
```js
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:3001' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
});
```

`client/postcss.config.js`:
```js
export default {
  plugins: { tailwindcss: {}, autoprefixer: {} },
};
```

`client/tailwind.config.js`:
```js
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: {} },
  plugins: [],
};
```

`client/index.html`:
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>StoryForge</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

`client/src/index.css`:
```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

`client/src/main.jsx`:
```jsx
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

`client/src/test/setup.js`:
```js
import '@testing-library/jest-dom';
```

- [ ] **Step 3: Write the failing test**

`client/src/App.test.jsx`:
```jsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App.jsx';

describe('App', () => {
  it('renders the StoryForge heading', () => {
    render(<App />);
    expect(screen.getByText('StoryForge')).toBeInTheDocument();
  });
});
```

- [ ] **Step 4: Install dependencies and run the test to verify it fails**

Run (from repo root): `npm install`
Run: `npm run test -w client`
Expected: FAIL — `client/src/App.jsx` does not exist.

- [ ] **Step 5: Write `client/src/App.jsx`**

```jsx
export default function App() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">StoryForge</h1>
    </div>
  );
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm run test -w client`
Expected: PASS — 1 test passed.

- [ ] **Step 7: Commit**

```bash
git add client package-lock.json
git commit -m "chore(client): scaffold Vite + React + Tailwind + Vitest"
```

---

### Task 9: apiClient + Zustand stores

**Files:**
- Create: `client/src/lib/apiClient.js`
- Create: `client/src/lib/apiClient.test.js`
- Create: `client/src/store/projectStore.js`
- Create: `client/src/store/provenanceStore.js`
- Create: `client/src/store/provenanceStore.test.js`

**Interfaces:**
- Produces: `generateBrief({ projectId, roughIdea, medium, client })` and `getProvenance(projectId)` from `apiClient.js`, both throwing `Error(message)` on a non-OK response. `useProjectStore` with `{ activeProject: { id, title, brief }, setBrief(brief) }`. `useProvenanceStore` with `{ events, humanContributionPct, setProvenance(events, pct) }`. Pages in Tasks 10–11 depend on these exact names.

- [ ] **Step 1: Write the failing apiClient tests**

`client/src/lib/apiClient.test.js`:
```js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateBrief, getProvenance } from './apiClient.js';

describe('apiClient', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it('generateBrief resolves with brief and event on success', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ brief: { title: 'X' }, event: { id: 'e1' } }),
    });
    const result = await generateBrief({ projectId: 'p1', roughIdea: 'idea' });
    expect(result.brief.title).toBe('X');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/brief/generate',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('generateBrief throws with the server error message on failure', async () => {
    global.fetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'roughIdea is required' }) });
    await expect(generateBrief({ projectId: 'p1', roughIdea: '' })).rejects.toThrow('roughIdea is required');
  });

  it('getProvenance resolves with events and humanContributionPct', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ events: [], humanContributionPct: 0 }) });
    const result = await getProvenance('p1');
    expect(result.humanContributionPct).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -w client`
Expected: FAIL — `client/src/lib/apiClient.js` does not exist.

- [ ] **Step 3: Write `client/src/lib/apiClient.js`**

```js
const BASE = '/api';

export async function generateBrief({ projectId, roughIdea, medium, client }) {
  const res = await fetch(`${BASE}/brief/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, roughIdea, medium, client }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to generate brief');
  return json;
}

export async function getProvenance(projectId) {
  const res = await fetch(`${BASE}/provenance/${projectId}`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to load provenance');
  return json;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test -w client`
Expected: PASS — 4 tests passed total.

- [ ] **Step 5: Write the failing provenanceStore test**

`client/src/store/provenanceStore.test.js`:
```js
import { describe, it, expect } from 'vitest';
import { useProvenanceStore } from './provenanceStore.js';

describe('useProvenanceStore', () => {
  it('starts with empty events and 0 pct', () => {
    expect(useProvenanceStore.getState().events).toEqual([]);
    expect(useProvenanceStore.getState().humanContributionPct).toBe(0);
  });

  it('setProvenance updates events and pct', () => {
    useProvenanceStore.getState().setProvenance([{ id: 'e1' }], 72);
    expect(useProvenanceStore.getState().events).toEqual([{ id: 'e1' }]);
    expect(useProvenanceStore.getState().humanContributionPct).toBe(72);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npm run test -w client`
Expected: FAIL — `client/src/store/provenanceStore.js` does not exist.

- [ ] **Step 7: Write `client/src/store/projectStore.js` and `client/src/store/provenanceStore.js`**

`client/src/store/projectStore.js`:
```js
import { create } from 'zustand';

export const useProjectStore = create((set) => ({
  activeProject: { id: 'meridian-2025-001', title: 'Meridian Brand Campaign', brief: null },
  setBrief: (brief) => set((state) => ({ activeProject: { ...state.activeProject, brief } })),
}));
```

`client/src/store/provenanceStore.js`:
```js
import { create } from 'zustand';

export const useProvenanceStore = create((set) => ({
  events: [],
  humanContributionPct: 0,
  setProvenance: (events, humanContributionPct) => set({ events, humanContributionPct }),
}));
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `npm run test -w client`
Expected: PASS — 6 tests passed total.

- [ ] **Step 9: Commit**

```bash
git add client/src/lib client/src/store
git commit -m "feat(client): add apiClient and Zustand project/provenance stores"
```

---

### Task 10: Brief Builder page wired to the real API

**Files:**
- Create: `client/src/pages/BriefBuilder.jsx`
- Create: `client/src/pages/BriefBuilder.test.jsx`

**Interfaces:**
- Consumes: `generateBrief` from `apiClient.js`, `useProjectStore` (Task 9).
- Produces: a `BriefBuilder` component that calls `generateBrief`, stores the result via `setBrief`, and renders the generated title/audience, used by `App.jsx` in Task 11.

- [ ] **Step 1: Write the failing tests**

`client/src/pages/BriefBuilder.test.jsx`:
```jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import BriefBuilder from './BriefBuilder.jsx';
import { generateBrief } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';

vi.mock('../lib/apiClient.js', () => ({
  generateBrief: vi.fn(),
}));

describe('BriefBuilder', () => {
  beforeEach(() => {
    useProjectStore.setState({ activeProject: { id: 'p1', title: 'Test', brief: null } });
    generateBrief.mockReset();
  });

  it('generates a brief and displays the result', async () => {
    generateBrief.mockResolvedValue({
      brief: { title: 'Meridian — Creative Brief', audience: 'Eco-conscious 25-35' },
      event: { id: 'e1' },
    });

    render(<BriefBuilder />);
    fireEvent.change(screen.getByTestId('rough-idea'), {
      target: { value: 'A sustainable outdoor campaign' },
    });
    fireEvent.click(screen.getByText('Generate with Granite'));

    await waitFor(() => expect(screen.getByTestId('brief-output')).toBeInTheDocument());
    expect(screen.getByText('Meridian — Creative Brief')).toBeInTheDocument();
  });

  it('shows an error message when generation fails', async () => {
    generateBrief.mockRejectedValue(new Error('roughIdea is required'));

    render(<BriefBuilder />);
    fireEvent.click(screen.getByText('Generate with Granite'));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('roughIdea is required'));
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -w client`
Expected: FAIL — `client/src/pages/BriefBuilder.jsx` does not exist.

- [ ] **Step 3: Write `client/src/pages/BriefBuilder.jsx`**

```jsx
import { useState } from 'react';
import { generateBrief } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';

export default function BriefBuilder() {
  const [roughIdea, setRoughIdea] = useState('');
  const [medium, setMedium] = useState('Brand Campaign');
  const [client, setClient] = useState('Meridian Outdoor Co.');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const activeProject = useProjectStore((s) => s.activeProject);
  const setBrief = useProjectStore((s) => s.setBrief);

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const { brief } = await generateBrief({ projectId: activeProject.id, roughIdea, medium, client });
      setBrief(brief);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-8">
      <h1 className="text-xl font-bold mb-4">Creative Brief Builder</h1>
      <textarea
        data-testid="rough-idea"
        className="w-full border p-2 mb-2"
        value={roughIdea}
        onChange={(e) => setRoughIdea(e.target.value)}
        placeholder="Describe the project, goal, or prompt"
      />
      <div className="flex gap-2 mb-2">
        <input className="border p-2" value={medium} onChange={(e) => setMedium(e.target.value)} />
        <input className="border p-2" value={client} onChange={(e) => setClient(e.target.value)} />
      </div>
      <button
        onClick={handleGenerate}
        disabled={loading}
        className="bg-indigo-600 text-white px-4 py-2 rounded"
      >
        {loading ? 'Generating…' : 'Generate with Granite'}
      </button>
      {error && (
        <div role="alert" className="text-red-600 mt-2">
          {error}
        </div>
      )}
      {activeProject.brief && (
        <div className="mt-4 border p-4" data-testid="brief-output">
          <h2 className="font-bold">{activeProject.brief.title}</h2>
          <p>{activeProject.brief.audience}</p>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test -w client`
Expected: PASS — 8 tests passed total.

- [ ] **Step 5: Commit**

```bash
git add client/src/pages/BriefBuilder.jsx client/src/pages/BriefBuilder.test.jsx
git commit -m "feat(client): wire Brief Builder page to the real API"
```

---

### Task 11: Provenance Ledger + Home pages, final App wiring

**Files:**
- Create: `client/src/pages/ProvenanceLedger.jsx`
- Create: `client/src/pages/ProvenanceLedger.test.jsx`
- Create: `client/src/pages/Home.jsx`
- Create: `client/src/pages/Home.test.jsx`
- Modify: `client/src/App.jsx`
- Modify: `README.md`

**Interfaces:**
- Consumes: `getProvenance` from `apiClient.js`, `useProjectStore`, `useProvenanceStore` (Task 9).
- Produces: the final `App` shell with sidebar navigation between Home, Brief Builder, and Provenance Ledger.

- [ ] **Step 1: Write the failing ProvenanceLedger test**

`client/src/pages/ProvenanceLedger.test.jsx`:
```jsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import ProvenanceLedger from './ProvenanceLedger.jsx';
import { getProvenance } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
}));

describe('ProvenanceLedger', () => {
  it('loads and displays events and contribution pct', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({
      events: [{ id: 'e1', actorType: 'human', action: 'edit', component: 'brief' }],
      humanContributionPct: 100,
    });

    render(<ProvenanceLedger />);

    await waitFor(() => expect(screen.getByTestId('human-pct')).toHaveTextContent('100% Human'));
    expect(screen.getAllByTestId('provenance-event')).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -w client`
Expected: FAIL — `client/src/pages/ProvenanceLedger.jsx` does not exist.

- [ ] **Step 3: Write `client/src/pages/ProvenanceLedger.jsx`**

```jsx
import { useEffect, useState } from 'react';
import { getProvenance } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

export default function ProvenanceLedger() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { events, humanContributionPct, setProvenance } = useProvenanceStore();
  const [error, setError] = useState(null);

  useEffect(() => {
    getProvenance(activeProject.id)
      .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
      .catch((err) => setError(err.message));
  }, [activeProject.id, setProvenance]);

  return (
    <div className="p-8">
      <h1 className="text-xl font-bold mb-4">Provenance Ledger</h1>
      {error && <div role="alert">{error}</div>}
      <div data-testid="human-pct" className="mb-4 font-bold">
        {humanContributionPct}% Human
      </div>
      <ul>
        {events.map((e) => (
          <li key={e.id} data-testid="provenance-event">
            <strong>{e.actorType}</strong> — {e.action} ({e.component})
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -w client`
Expected: PASS — 9 tests passed total.

- [ ] **Step 5: Write the failing Home test**

`client/src/pages/Home.test.jsx`:
```jsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import Home from './Home.jsx';
import { getProvenance } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
}));

describe('Home', () => {
  it('shows the active project title and human contribution percentage', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 72 });

    render(<Home />);

    expect(screen.getByText('Meridian Brand Campaign')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('home-pct')).toHaveTextContent('72% Human Contribution')
    );
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npm run test -w client`
Expected: FAIL — `client/src/pages/Home.jsx` does not exist.

- [ ] **Step 7: Write `client/src/pages/Home.jsx`**

```jsx
import { useEffect } from 'react';
import { getProvenance } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

export default function Home() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { humanContributionPct, setProvenance } = useProvenanceStore();

  useEffect(() => {
    getProvenance(activeProject.id)
      .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
      .catch(() => {});
  }, [activeProject.id, setProvenance]);

  return (
    <div className="p-8">
      <h1 className="text-xl font-bold">{activeProject.title}</h1>
      <div data-testid="home-pct">{humanContributionPct}% Human Contribution</div>
    </div>
  );
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm run test -w client`
Expected: PASS — 10 tests passed total.

- [ ] **Step 9: Rewrite `client/src/App.jsx` to wire up navigation**

```jsx
import { useState } from 'react';
import Home from './pages/Home.jsx';
import BriefBuilder from './pages/BriefBuilder.jsx';
import ProvenanceLedger from './pages/ProvenanceLedger.jsx';

const PAGES = { home: Home, brief: BriefBuilder, provenance: ProvenanceLedger };

export default function App() {
  const [page, setPage] = useState('home');
  const Page = PAGES[page];

  return (
    <div className="flex">
      <nav className="w-48 border-r p-4 space-y-2">
        <div className="font-bold mb-4">StoryForge</div>
        {Object.keys(PAGES).map((key) => (
          <button key={key} className="block text-left w-full" onClick={() => setPage(key)}>
            {key}
          </button>
        ))}
      </nav>
      <main className="flex-1">
        <Page />
      </main>
    </div>
  );
}
```

- [ ] **Step 10: Run the full client suite to verify App.test.jsx (Task 8) still passes**

Run: `npm run test -w client`
Expected: PASS — 10 tests passed total. `App.test.jsx` still finds the text "StoryForge" in the sidebar; `Home`'s `useEffect` swallows its fetch rejection in jsdom so no unhandled-rejection noise.

- [ ] **Step 11: Run the entire monorepo test suite**

Run (from repo root): `npm test`
Expected: PASS — all 16 server tests and all 10 client tests pass.

- [ ] **Step 12: Update `README.md` with a real quick start**

```markdown
# StoryForge

Creative production operating system — real full-stack vertical slice.

## Quick start

```bash
npm install
npm run dev:server   # http://localhost:3001
npm run dev:client    # http://localhost:5173 (proxies /api to the server)
```

Open http://localhost:5173, go to **brief**, enter a rough idea, and click
"Generate with Granite" (currently a mocked `watsonxService` — see
`server/services/watsonxService.js`). Then open **provenance** to see the
real event the generation call logged, and **home** to see the live human
contribution percentage computed from those events.

## Tests

```bash
npm test
```

## Architecture notes

- `server/services/watsonxService.js` is mocked. Swapping in real IBM
  watsonx.ai credentials means replacing this one file's implementation
  while keeping its `generateBrief(roughIdea, context)` signature —
  no caller changes needed.
- See `ARCHITECTURE.md`, `INTEGRATIONS.md`, and `ARCHITECTURE_DECISIONS.md`
  for the full target architecture this slice is built toward.
```

- [ ] **Step 13: Commit**

```bash
git add client/src/pages client/src/App.jsx README.md
git commit -m "feat(client): wire Home and Provenance Ledger pages, finish app shell"
```

---

## Manual Smoke Test (not automated — run once after Task 11)

1. `npm run dev:server` in one terminal, `npm run dev:client` in another.
2. Open `http://localhost:5173`. Confirm sidebar shows `home`, `brief`, `provenance`.
3. Click `brief`, type a rough idea, click "Generate with Granite". Confirm a brief title/audience appears.
4. Click `provenance`. Confirm one `ai` event with `component: brief` is listed and the percentage is `0% Human` (no human events logged yet).
5. `curl -X POST http://localhost:3001/api/provenance/meridian-2025-001 -H "Content-Type: application/json" -d "{\"actorType\":\"human\",\"action\":\"edit\",\"component\":\"brief\"}"`, then reload `provenance` in the browser and confirm the percentage updates to `50% Human`.
