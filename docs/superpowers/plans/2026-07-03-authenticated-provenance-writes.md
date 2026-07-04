# Authenticated Provenance Writes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require a bearer token to write to the provenance ledger and derive the actor from the authenticated principal, so the "% human" metric can no longer be forged.

**Architecture:** A token→principal `authService` (built on `node:crypto`) plus a `requireAuth` Express middleware factory. Both write routes (`POST /brief/generate`, `POST /provenance/:id`) apply the middleware; the provenance handler stops reading actor identity from the body and forces `actorType:'human'` + `actorId:req.user.id`. Reads stay public.

**Tech Stack:** Node.js (ESM) + Express + `node:crypto` + `node:sqlite` + Vitest/Supertest (server); React + Vitest (client). No new runtime dependencies.

## Global Constraints

- No new runtime dependency — auth is `node:crypto` (`createHash` for token hashing). Do NOT use `createRequire` for `node:crypto`.
- The user store never holds plaintext tokens: it keys on `sha256(token)` → `{ id, name }`. Lookup is by hash (a Map), which avoids per-character timing leaks — so no raw-string `timingSafeEqual` compare is needed and none should be added.
- `AUTH_TOKENS` env var (JSON array of `{ token, id, name }`) configures the store; when unset, seed the exported `DEV_TOKENS` and warn — warning suppressed under `NODE_ENV=test` (mirrors the signing-key pattern). Malformed `AUTH_TOKENS` JSON logs an error and falls back to `DEV_TOKENS` (never crash).
- `requireAuth` responds `401 { error: 'authentication required' }` on a missing/malformed `Authorization` header or unknown token, and does NOT call `next()`. On success it sets `req.user = { id, name }`.
- The provenance `POST` handler reads only `action`, `component`, `metadata` from the body. It always writes `actorType:'human'` and `actorId:req.user.id`. Body `actorType`/`actorId` are never read. `action` is still required (400 if missing).
- Reads (`GET /provenance/:id`, `/verify`, `/certificate`) stay public — never behind `requireAuth`.
- Honest-caveat: comments frame this as write attribution to a token holder, not identity attestation.
- Additive/coherent: the task that adds the middleware also migrates every existing write-endpoint test to send a token, and leaves the full suite green at that task's end — never red across tasks. All work is TDD.

---

### Task 1: authService (token → principal)

**Files:**
- Create: `server/services/authService.js`
- Test: `server/test/authService.test.js`

**Interfaces:**
- Produces:
  - `DEV_TOKENS` — exported array `[{ token, id, name }, …]` used when `AUTH_TOKENS` is unset (also imported by tests to authenticate).
  - `loadUserStore()` → `Map<sha256(token), { id, name }>`.
  - `resolvePrincipal(userStore, token)` → `{ id, name } | null`.

- [ ] **Step 1: Write the failing test**

Create `server/test/authService.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { loadUserStore, resolvePrincipal, DEV_TOKENS } from '../services/authService.js';

describe('authService', () => {
  it('resolves a known dev token to its principal', () => {
    const store = loadUserStore();
    const principal = resolvePrincipal(store, DEV_TOKENS[0].token);
    expect(principal).toEqual({ id: DEV_TOKENS[0].id, name: DEV_TOKENS[0].name });
  });

  it('returns null for an unknown token', () => {
    expect(resolvePrincipal(loadUserStore(), 'not-a-real-token')).toBeNull();
  });

  it('returns null for an empty or missing token', () => {
    const store = loadUserStore();
    expect(resolvePrincipal(store, '')).toBeNull();
    expect(resolvePrincipal(store, undefined)).toBeNull();
  });

  it('keys the store on the token hash, not plaintext', () => {
    const store = loadUserStore();
    // The raw token is not a key; only its hash is.
    expect(store.has(DEV_TOKENS[0].token)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/authService.test.js --root server`
Expected: FAIL — `../services/authService.js` does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `server/services/authService.js`:

```js
import { createHash } from 'node:crypto';

// Dev tokens used when AUTH_TOKENS is not configured. Exported so tests (and a
// local dev client) can authenticate against the default store. NOT for
// production — bearer tokens attribute a write to the token HOLDER, verified by
// the server; they do not prove the holder's real-world identity, and are only
// as secret as the transport.
export const DEV_TOKENS = [
  { token: 'dev-token-ana', id: 'ana', name: 'Ana Reyes' },
  { token: 'dev-token-marco', id: 'marco', name: 'Marco Lim' },
];

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

// Build Map<sha256(token), { id, name }>. Never stores plaintext tokens.
function buildStore(entries) {
  const store = new Map();
  for (const { token, id, name } of entries) {
    store.set(hashToken(token), { id, name });
  }
  return store;
}

export function loadUserStore() {
  const raw = process.env.AUTH_TOKENS;
  if (raw) {
    try {
      return buildStore(JSON.parse(raw));
    } catch {
      console.error('[authService] AUTH_TOKENS is not valid JSON — falling back to dev tokens.');
    }
  }
  if (process.env.NODE_ENV !== 'test') {
    console.warn('[authService] No AUTH_TOKENS set — using built-in dev tokens. Do not use in production.');
  }
  return buildStore(DEV_TOKENS);
}

// Resolve a bearer token to its principal, or null. Lookup is by token hash
// (constant work per lookup), so there is no per-character comparison to leak.
export function resolvePrincipal(userStore, token) {
  if (!token) return null;
  return userStore.get(hashToken(token)) ?? null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/authService.test.js --root server`
Expected: PASS (4 tests, no warnings — `NODE_ENV=test` suppresses the dev-token warning).

- [ ] **Step 5: Commit**

```bash
git add server/services/authService.js server/test/authService.test.js
git commit -m "feat(server): add token-to-principal authService"
```

---

### Task 2: requireAuth middleware

**Files:**
- Create: `server/middleware/requireAuth.js`
- Test: `server/test/requireAuth.test.js`

**Interfaces:**
- Consumes: `resolvePrincipal` (Task 1).
- Produces: `makeRequireAuth(userStore)` → Express middleware `(req, res, next)`. On a valid `Authorization: Bearer <token>` it sets `req.user = { id, name }` and calls `next()`; otherwise responds `401 { error: 'authentication required' }`.

- [ ] **Step 1: Write the failing test**

Create `server/test/requireAuth.test.js`:

```js
import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { makeRequireAuth } from '../middleware/requireAuth.js';
import { loadUserStore, DEV_TOKENS } from '../services/authService.js';

function appWithProbe() {
  const app = express();
  const requireAuth = makeRequireAuth(loadUserStore());
  app.get('/probe', requireAuth, (req, res) => res.status(200).json({ user: req.user }));
  return app;
}

describe('makeRequireAuth', () => {
  it('401s when the Authorization header is missing', async () => {
    const res = await request(appWithProbe()).get('/probe');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/authentication/i);
  });

  it('401s when the scheme is not Bearer', async () => {
    const res = await request(appWithProbe()).get('/probe').set('Authorization', 'Basic abc');
    expect(res.status).toBe(401);
  });

  it('401s on an unknown token', async () => {
    const res = await request(appWithProbe()).get('/probe').set('Authorization', 'Bearer nope');
    expect(res.status).toBe(401);
  });

  it('sets req.user and passes through on a valid token', async () => {
    const res = await request(appWithProbe())
      .get('/probe')
      .set('Authorization', `Bearer ${DEV_TOKENS[0].token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: DEV_TOKENS[0].id, name: DEV_TOKENS[0].name });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/requireAuth.test.js --root server`
Expected: FAIL — `../middleware/requireAuth.js` does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `server/middleware/requireAuth.js`:

```js
import { resolvePrincipal } from '../services/authService.js';

// Express middleware factory. Rejects requests without a valid Bearer token
// (401); on success attaches the resolved principal as req.user. This gives
// writes an authenticated author — attribution to the token holder, not proof
// of the holder's real-world identity.
export function makeRequireAuth(userStore) {
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const match = /^Bearer (.+)$/.exec(header);
    const principal = match && resolvePrincipal(userStore, match[1]);
    if (!principal) {
      return res.status(401).json({ error: 'authentication required' });
    }
    req.user = principal;
    next();
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/requireAuth.test.js --root server`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add server/middleware/requireAuth.js server/test/requireAuth.test.js
git commit -m "feat(server): add requireAuth bearer-token middleware"
```

---

### Task 3: Enforce auth on writes + forge-fix + migrate existing tests

This is the largest task: it wires auth into both write routes, removes the body-driven actor identity from the provenance handler, and updates every existing test that writes to those endpoints. The full server suite must be green at the end.

**Files:**
- Modify: `server/routes/brief.js`
- Modify: `server/routes/provenance.js`
- Modify: `server/app.js`
- Modify (test): `server/test/brief.route.test.js`
- Modify (test): `server/test/provenance.route.test.js`
- Modify (test): `server/test/integration.test.js`

**Interfaces:**
- Consumes: `makeRequireAuth` (Task 2), `loadUserStore`/`DEV_TOKENS` (Task 1).
- Produces:
  - `createBriefRouter({ watsonxService, provenanceService, requireAuth })` — applies `requireAuth` to `POST /generate`.
  - `createProvenanceRouter({ provenanceService, signingService, requireAuth })` — applies `requireAuth` to `POST /:projectId`; the handler writes `actorType:'human'`, `actorId:req.user.id`, reading only `action`/`component`/`metadata` from the body.
  - `createApp({ db, signingService, userStore } = {})` — builds `requireAuth = makeRequireAuth(userStore || loadUserStore())` and injects it into both routers.

- [ ] **Step 1: Rewrite the write-endpoint tests to expect auth (the failing tests)**

Replace the entire contents of `server/test/brief.route.test.js` with:

```js
import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';
import { createBriefRouter } from '../routes/brief.js';
import { DEV_TOKENS } from '../services/authService.js';

const BEARER = `Bearer ${DEV_TOKENS[0].token}`;

describe('POST /api/brief/generate', () => {
  it('401s without a bearer token', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1', roughIdea: 'idea' });
    expect(res.status).toBe(401);
  });

  it('returns 400 when projectId is missing', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ roughIdea: 'idea' });
    expect(res.status).toBe(400);
  });

  it('returns 400 when roughIdea is missing', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId: 'p1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/roughIdea/);
  });

  it('generates a brief and logs an ai provenance event', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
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

// Router-level tests with injected services, to exercise failure paths that
// the real (always-succeeding) mocked watsonxService can't produce. These mount
// the router directly with a pass-through requireAuth (auth is covered by the
// createApp tests above and requireAuth's own tests).
describe('brief router error mapping', () => {
  const okBrief = {
    title: 't',
    _meta: { model: 'ibm/granite-13b-instruct-v2', temperature: 0.6, tokens: 200 },
  };
  const passThroughAuth = (req, res, next) => next();

  function makeApp({ watsonxService, provenanceService } = {}) {
    const app = express();
    app.use(express.json());
    app.use(
      '/api/brief',
      createBriefRouter({
        watsonxService: watsonxService || { generateBrief: async () => okBrief },
        provenanceService: provenanceService || { addEvent: () => ({ id: 'e1' }) },
        requireAuth: passThroughAuth,
      })
    );
    return app;
  }

  it('returns 502 when the generation service throws (upstream failure)', async () => {
    const app = makeApp({
      watsonxService: { generateBrief: async () => { throw new Error('watsonx request timed out'); } },
    });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1', roughIdea: 'a real idea' });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/timed out/);
  });

  it('returns 500 when provenance logging fails after a successful generation', async () => {
    const app = makeApp({
      provenanceService: { addEvent: () => { throw new Error('database is locked'); } },
    });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1', roughIdea: 'a real idea' });
    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/locked/);
  });

  it('still returns 400 (not 502) for a missing roughIdea, without calling the service', async () => {
    let called = false;
    const app = makeApp({
      watsonxService: { generateBrief: async () => { called = true; return okBrief; } },
    });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1' });
    expect(res.status).toBe(400);
    expect(called).toBe(false);
  });
});
```

Replace the entire contents of `server/test/provenance.route.test.js` with:

```js
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';
import { verifyCertificate } from '../services/verifyCertificate.js';
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';
import { DEV_TOKENS } from '../services/authService.js';

const BEARER = `Bearer ${DEV_TOKENS[0].token}`;

// Authenticated POST helper: seeds a human event as the dev user.
function postEvent(app, projectId, body) {
  return request(app).post(`/api/provenance/${projectId}`).set('Authorization', BEARER).send(body);
}

describe('provenance routes', () => {
  it('GET returns empty events and 0 pct for an unknown project', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).get('/api/provenance/unknown-project');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events: [], humanContributionPct: 0 });
  });

  it('POST 401s without a bearer token', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/provenance/p1').send({ action: 'edit' });
    expect(res.status).toBe(401);
  });

  it('POST rejects a missing action', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await postEvent(app, 'p1', { component: 'brief' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/action/);
  });

  it('POST records the authenticated user as a human actor, ignoring body-claimed identity', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const post = await postEvent(app, 'p1', {
      actorType: 'ai',
      actorId: 'someone-else',
      action: 'edit',
      component: 'brief',
    });
    expect(post.status).toBe(201);
    const res = await request(app).get('/api/provenance/p1');
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0].actorType).toBe('human');
    expect(res.body.events[0].actorId).toBe(DEV_TOKENS[0].id);
    expect(res.body.humanContributionPct).toBe(100);
  });

  it('GET /:projectId/verify returns a valid result for an untampered chain', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body.brokenAt).toBeNull();
  });

  it('GET /:projectId/verify reflects tampering with the stored ledger', async () => {
    const db = createDb(':memory:');
    const app = createApp({ db });
    await postEvent(app, 'p1', { action: 'edit' });
    db.prepare("UPDATE provenance_events SET action = 'HACKED' WHERE project_id = 'p1'").run();
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(false);
    expect(res.body.brokenAt).toBeTypeOf('string');
  });

  it('POST then GET reflects the logged event and contribution pct', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit', component: 'brief' });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.humanContributionPct).toBe(100);
  });

  it('GET /:projectId/verify includes a valid signature and public key', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
    expect(res.body.signatureValid).toBe(true);
    expect(res.body.publicKey).toContain('BEGIN PUBLIC KEY');
    expect(typeof res.body.signature).toBe('string');
    expect(typeof res.body.chainHead).toBe('string');
  });

  it('GET /:projectId/certificate returns a certificate that verifies offline', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/certificate');
    expect(res.status).toBe(200);
    expect(verifyCertificate(res.body).valid).toBe(true);
  });

  it('a downloaded certificate fails verification once an event is altered', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit' });
    const { body: cert } = await request(app).get('/api/provenance/p1/certificate');
    cert.events[0].action = 'TAMPERED';
    expect(verifyCertificate(cert).valid).toBe(false);
  });

  it('reports signatureValid:false when the signing keypair is misconfigured', async () => {
    const a = loadOrCreateKeyPair();
    const b = loadOrCreateKeyPair();
    const mismatched = createSigningService({ privateKey: a.privateKey, publicKey: b.publicKey });
    const app = createApp({ db: createDb(':memory:'), signingService: mismatched });
    await postEvent(app, 'p1', { action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.body.signatureValid).toBe(false);
  });
});
```

In `server/test/integration.test.js`, add the token import and authenticate both writes. Change the import block (top of file) to add:

```js
import { DEV_TOKENS } from '../services/authService.js';

const BEARER = `Bearer ${DEV_TOKENS[0].token}`;
```

Then update the two POSTs. Replace the first test's brief POST:

```js
    const gen = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId, roughIdea: 'A campaign about honest gear', client: 'Meridian' });
```

Replace the second test's two POSTs:

```js
    await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId, roughIdea: 'idea' });
    await request(app)
      .post(`/api/provenance/${projectId}`)
      .set('Authorization', BEARER)
      .send({ action: 'edit', component: 'brief' });
```

(The second test still expects `humanContributionPct` 50 — one ai event from the brief route, one human event from the authenticated provenance POST.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run --root server`
Expected: FAIL — the new `401`/anti-forge tests fail because auth isn't wired yet (writes still succeed without a token; the provenance handler still stores body `actorType:'ai'`). Some previously-passing write tests now also fail for the same reason.

- [ ] **Step 3: Wire auth into the routers and app**

In `server/routes/brief.js`, change the factory signature and apply the middleware to the route (handler body unchanged):

```js
export function createBriefRouter({ watsonxService, provenanceService, requireAuth }) {
  const router = Router();

  router.post('/generate', requireAuth, async (req, res) => {
```

In `server/routes/provenance.js`, remove the `VALID_ACTOR_TYPES` constant and the actor-type validation, add `requireAuth` to the factory and the POST route, and force the actor from `req.user`. Replace the whole file with:

```js
import { Router } from 'express';

export function createProvenanceRouter({ provenanceService, signingService, requireAuth }) {
  const router = Router();

  router.get('/:projectId', (req, res) => {
    const events = provenanceService.getEvents(req.params.projectId);
    const humanContributionPct = provenanceService.humanContributionPct(events);
    res.status(200).json({ events, humanContributionPct });
  });

  router.get('/:projectId/verify', (req, res) => {
    const result = provenanceService.verifyChain(req.params.projectId);
    const chainHead = provenanceService.chainHead(req.params.projectId);
    const signature = signingService.sign(chainHead);
    const signatureValid = signingService.verify(chainHead, signature, signingService.publicKeyPem);
    res.status(200).json({
      ...result,
      chainHead,
      signature,
      publicKey: signingService.publicKeyPem,
      signatureValid,
    });
  });

  router.get('/:projectId/certificate', (req, res) => {
    res.status(200).json(provenanceService.buildCertificate(req.params.projectId, signingService));
  });

  // Writes require an authenticated user. The actor is the authenticated
  // principal, always logged as 'human' — the body cannot claim an actor type
  // or impersonate another user, so the human-contribution metric is not
  // forgeable through this endpoint. AI/system events are written server-side
  // only (e.g. the brief route), never here.
  router.post('/:projectId', requireAuth, (req, res) => {
    const { action, component, metadata } = req.body || {};
    if (!action) {
      return res.status(400).json({ error: 'action is required' });
    }
    const event = provenanceService.addEvent({
      projectId: req.params.projectId,
      actorType: 'human',
      actorId: req.user.id,
      action,
      component,
      metadata,
    });
    res.status(201).json({ event });
  });

  return router;
}
```

In `server/app.js`, import the auth pieces, build the middleware, and inject it into both routers. Change the import block (add below the existing imports):

```js
import { loadUserStore } from './services/authService.js';
import { makeRequireAuth } from './middleware/requireAuth.js';
```

Change the `createApp` signature and body top:

```js
export function createApp({ db, signingService, userStore } = {}) {
  const resolvedDb = db || createDb();
  const provenanceService = createProvenanceService(resolvedDb);
  const resolvedSigning = signingService || createSigningService(loadOrCreateKeyPair());
  const requireAuth = makeRequireAuth(userStore || loadUserStore());
```

Update the two write-router mounts to pass `requireAuth`:

```js
  app.use('/api/brief', createBriefRouter({ watsonxService, provenanceService, requireAuth }));
  app.use('/api/provenance', createProvenanceRouter({ provenanceService, signingService: resolvedSigning, requireAuth }));
```

(Leave the `/api/health` route, the 404 handler, and the error handler exactly as they are.)

- [ ] **Step 4: Run the full server suite to verify it passes**

Run: `npx vitest run --root server`
Expected: PASS — all server tests green, including the new `401` and anti-forge cases. `app.test.js` (malformed-JSON + 404) is unchanged and still green: body-parsing runs before the route-level `requireAuth`, so a malformed JSON body still yields the 400 JSON error.

- [ ] **Step 5: Commit**

```bash
git add server/routes/brief.js server/routes/provenance.js server/app.js server/test/brief.route.test.js server/test/provenance.route.test.js server/test/integration.test.js
git commit -m "feat(server): require auth on writes; derive provenance actor from principal"
```

---

### Task 4: Client attaches a bearer token to writes

**Files:**
- Create: `client/src/lib/authToken.js`
- Modify: `client/src/lib/apiClient.js`
- Test: `client/src/lib/apiClient.test.js` (add cases)

**Interfaces:**
- Produces: `AUTH_TOKEN` (dev stand-in for the logged-in user); `apiClient.generateBrief` sends `Authorization: Bearer <AUTH_TOKEN>`. Read calls send no auth header.

- [ ] **Step 1: Write the failing test**

In `client/src/lib/apiClient.test.js`, add these cases inside `describe('apiClient', …)`:

```js
  it('generateBrief sends an Authorization bearer header', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ brief: {}, event: {} }) });
    await generateBrief({ projectId: 'p1', roughIdea: 'idea' });
    const [, options] = global.fetch.mock.calls[0];
    expect(options.headers.Authorization).toMatch(/^Bearer .+/);
  });

  it('getProvenance sends no Authorization header (reads are public)', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ events: [], humanContributionPct: 0 }) });
    await getProvenance('p1');
    const [, options] = global.fetch.mock.calls[0];
    // getProvenance calls fetch(url) with no options object at all.
    expect(options).toBeUndefined();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/apiClient.test.js --root client`
Expected: FAIL — `generateBrief` sends only `Content-Type`; `options.headers.Authorization` is undefined.

- [ ] **Step 3: Write minimal implementation**

Create `client/src/lib/authToken.js`:

```js
// Dev stand-in for the logged-in user's bearer token. In a real deployment this
// would come from a login flow; for this slice it is a fixed dev token that
// matches the server's built-in DEV_TOKENS (Ana Reyes). It attributes writes to
// that user — it is not proof of identity.
export const AUTH_TOKEN = 'dev-token-ana';
```

In `client/src/lib/apiClient.js`, import the token and add the header to `generateBrief` only. Change the top:

```js
import { AUTH_TOKEN } from './authToken.js';

const BASE = '/api';
```

Replace the `generateBrief` `fetch` headers:

```js
  const res = await fetch(`${BASE}/brief/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH_TOKEN}` },
    body: JSON.stringify({ projectId, roughIdea, medium, client }),
  });
```

(Leave `getProvenance`, `verifyProvenance`, and `getCertificate` unchanged — reads carry no auth.)

- [ ] **Step 4: Run the client suite to verify it passes**

Run: `npm run test -w client`
Expected: PASS — all client tests, including the two new header assertions.

- [ ] **Step 5: Commit**

```bash
git add client/src/lib/authToken.js client/src/lib/apiClient.js client/src/lib/apiClient.test.js
git commit -m "feat(client): attach bearer token to brief generation write"
```

---

## Final Verification

- [ ] Run the full monorepo suite: `npm test`. Expected: all server and client tests green (the existing 83 plus authService, requireAuth, the anti-forge/401 cases, and the client header cases; minus the removed invalid-actorType test).
- [ ] Manual smoke (optional): start server + client with dev tokens (no `AUTH_TOKENS` set). In the client, generate a brief — it succeeds (the client sends Ana's dev token). Then `curl -XPOST localhost:3001/api/provenance/p1 -H 'content-type: application/json' -d '{"actorType":"ai","action":"edit"}'` with NO auth header → 401; with `-H 'authorization: Bearer dev-token-ana'` → 201 and a subsequent GET shows the event as `human`/`ana`, not `ai`.

## Notes for the Implementer

- **No new dependency.** Auth is `node:crypto` (`createHash`). Do not add a JWT/auth library.
- **Reads stay public.** `requireAuth` goes only on the two POST routes, never on the `/api/provenance` mount as a whole (that would block the public GETs).
- **The dev-token warning is gated on `NODE_ENV !== 'test'`** — keep test output pristine.
- Keep the honest framing: bearer tokens attribute a write to a token holder verified by the server; they do not attest real-world identity.
