# Tamper-Evident Provenance Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make StoryForge's provenance ledger tamper-evident by hash-chaining each event to the previous one per project, with a verify endpoint and a UI integrity badge that pinpoints the first tampered event.

**Architecture:** Each `provenance_events` row gains a `prev_hash` and an `entry_hash` (SHA-256 over the event's canonical content + the previous event's hash). A pure `hashChain` module owns canonicalization and hashing; `provenanceService` chains on write and re-walks the chain on `verifyChain`; a new route and a client badge surface the result. Editing/deleting/reordering any stored row breaks the recomputed chain detectably.

**Tech Stack:** Node.js (ESM) + Express + `node:sqlite` + `node:crypto` + Vitest/Supertest (server); React + Vitest + Testing Library (client).

## Global Constraints

- SQLite access is Node's built-in `node:sqlite` (`DatabaseSync`), imported in `db.js` via the existing `createRequire` workaround. `node:crypto` imports normally under Vitest (already used for `randomUUID`) — do NOT use `createRequire` for crypto.
- Hashing is `SHA-256`, hex-encoded, via `node:crypto`'s `createHash`. `entry_hash` is always a 64-char lowercase hex string.
- The chain is **per `project_id`**. A project's first event has `prev_hash = null`.
- Determinism rule: the hash input is `(prevHash ?? '') + '\n' + canonicalize(event)`, where `canonicalize` uses a fixed field order and recursively key-sorted `metadata`. This exact serialization must be used identically on write and on verify.
- `verifyChain` returns exactly `{ valid: boolean, length: number, brokenAt: string | null }` where `brokenAt` is the `id` of the first failing event, or `null` when valid. An empty project is `{ valid: true, length: 0, brokenAt: null }`.
- Additive only: existing `addEvent`/`getEvents` return shapes gain `prevHash`/`entryHash` but lose nothing; existing routes and client contracts are unchanged except for the new verify endpoint and badge.
- Honest-claim rule: code comments and UI/API copy must not describe this as tamper-*proof*. It is tamper-*evident* against edits that do not recompute the whole chain.
- All work is TDD: failing test first, watch it fail, minimal implementation, watch it pass, commit. Run the focused test while iterating; run the full workspace suite (`npm run test -w server` or `-w client`) once before each commit.

---

### Task 1: hashChain module (pure canonicalize + hash)

**Files:**
- Create: `server/services/hashChain.js`
- Test: `server/test/hashChain.test.js`

**Interfaces:**
- Produces:
  - `canonicalize(event)` → `string`. `event` is `{ id, projectId, timestamp, actorType, actorId?, action, component?, metadata? }`. Deterministic; `metadata` keys sorted recursively; `null`/absent `actorId`/`component` serialize to empty string; absent `metadata` treated as `{}`.
  - `computeEntryHash(event, prevHash)` → 64-char lowercase hex `string`. `prevHash` is a `string | null`.

- [ ] **Step 1: Write the failing test**

Create `server/test/hashChain.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { canonicalize, computeEntryHash } from '../services/hashChain.js';

const baseEvent = {
  id: 'evt-1',
  projectId: 'p1',
  timestamp: '2026-07-01T00:00:00.000Z',
  actorType: 'ai',
  actorId: 'ibm/granite-13b-instruct-v2',
  action: 'generate',
  component: 'brief',
  metadata: { model: 'x', tokens: 10 },
};

describe('canonicalize', () => {
  it('is deterministic regardless of metadata key insertion order', () => {
    const a = canonicalize({ ...baseEvent, metadata: { model: 'x', tokens: 10 } });
    const b = canonicalize({ ...baseEvent, metadata: { tokens: 10, model: 'x' } });
    expect(a).toBe(b);
  });

  it('treats null actorId/component and absent metadata as fixed sentinels', () => {
    const a = canonicalize({
      id: 'e', projectId: 'p', timestamp: 't', actorType: 'human',
      actorId: null, action: 'edit', component: null, metadata: {},
    });
    const b = canonicalize({
      id: 'e', projectId: 'p', timestamp: 't', actorType: 'human', action: 'edit',
    });
    expect(a).toBe(b);
  });
});

describe('computeEntryHash', () => {
  it('returns a 64-char lowercase hex string', () => {
    expect(computeEntryHash(baseEvent, null)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is stable for the same event and prevHash', () => {
    expect(computeEntryHash(baseEvent, 'abc')).toBe(computeEntryHash(baseEvent, 'abc'));
  });

  it('changes when any hashed field changes', () => {
    const h = computeEntryHash(baseEvent, null);
    expect(computeEntryHash({ ...baseEvent, actorType: 'human' }, null)).not.toBe(h);
    expect(computeEntryHash({ ...baseEvent, metadata: { model: 'y' } }, null)).not.toBe(h);
  });

  it('changes when prevHash changes (chain linkage)', () => {
    expect(computeEntryHash(baseEvent, null)).not.toBe(computeEntryHash(baseEvent, 'prev'));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/hashChain.test.js --root server`
Expected: FAIL — `Failed to load url ../services/hashChain.js` (module does not exist yet).

- [ ] **Step 3: Write minimal implementation**

Create `server/services/hashChain.js`:

```js
import { createHash } from 'node:crypto';

// Recursively key-sorted JSON so a logically-identical object always
// serializes to the same string regardless of property insertion order.
function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(stableStringify).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

// Deterministic serialization of an event's hashed content. Field order is
// fixed; nullable/absent fields collapse to a fixed sentinel so presence and
// absence are unambiguous. This exact string must be produced identically on
// write and on verify.
export function canonicalize(event) {
  return [
    event.id,
    event.projectId,
    event.timestamp,
    event.actorType,
    event.actorId ?? '',
    event.action,
    event.component ?? '',
    stableStringify(event.metadata ?? {}),
  ].join('\n');
}

// SHA-256 over the previous hash + this event's canonical content. This makes
// the ledger tamper-EVIDENT: any edit to a stored row changes its recomputed
// hash and breaks every downstream link. It is NOT tamper-PROOF — an actor who
// can rewrite the whole chain could re-derive valid hashes; defending against
// that needs signing the chain head (a separate, deferred cycle).
export function computeEntryHash(event, prevHash) {
  const input = (prevHash ?? '') + '\n' + canonicalize(event);
  return createHash('sha256').update(input).digest('hex');
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/hashChain.test.js --root server`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add server/services/hashChain.js server/test/hashChain.test.js
git commit -m "feat(server): add pure hashChain canonicalize + computeEntryHash"
```

---

### Task 2: schema columns + chained writes

**Files:**
- Modify: `server/db/schema.sql`
- Modify: `server/services/provenanceService.js`
- Test: `server/test/provenanceService.test.js` (add cases)

**Interfaces:**
- Consumes: `computeEntryHash(event, prevHash)` from Task 1.
- Produces:
  - `addEvent(...)` now returns the event object plus `prevHash: string | null` and `entryHash: string`, and persists both. First event per project has `prevHash === null`.
  - `getEvents(projectId)` now includes `prevHash` and `entryHash` on each returned event (in addition to the existing fields).

- [ ] **Step 1: Write the failing test**

Add these cases inside the `describe('provenanceService', ...)` block in `server/test/provenanceService.test.js` (after the existing `humanContributionPct` cases, before the metadata round-trip case):

```js
  it('chains events: first event has null prevHash, next links to it', () => {
    const first = service.addEvent({ projectId: 'chain', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'chain', actorType: 'ai', action: 'b' });
    expect(first.prevHash).toBe(null);
    expect(first.entryHash).toMatch(/^[0-9a-f]{64}$/);
    expect(second.prevHash).toBe(first.entryHash);
  });

  it('getEvents returns the stored prevHash/entryHash for each event', () => {
    const first = service.addEvent({ projectId: 'chain2', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'chain2', actorType: 'ai', action: 'b' });
    const [g1, g2] = service.getEvents('chain2');
    expect(g1.entryHash).toBe(first.entryHash);
    expect(g2.prevHash).toBe(first.entryHash);
    expect(g2.entryHash).toBe(second.entryHash);
  });

  it('starts an independent chain per project', () => {
    service.addEvent({ projectId: 'proj-a', actorType: 'human', action: 'a' });
    const bFirst = service.addEvent({ projectId: 'proj-b', actorType: 'human', action: 'a' });
    expect(bFirst.prevHash).toBe(null);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/provenanceService.test.js --root server`
Expected: FAIL — the new cases fail because `addEvent`/`getEvents` do not yet return `prevHash`/`entryHash` (and the DB has no such columns). Existing cases still pass.

- [ ] **Step 3: Write minimal implementation**

First, add the two columns to `server/db/schema.sql` — replace the `provenance_events` table definition with:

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
```

(Leave the `projects` table below it unchanged.)

Then update `server/services/provenanceService.js`. The file already has `import { randomUUID } from 'node:crypto';` on line 1 — add ONE new import line directly below it (do not duplicate the `randomUUID` import):

```js
import { computeEntryHash } from './hashChain.js';
```

Replace the `insertStmt` and `selectStmt` definitions with:

```js
  const insertStmt = db.prepare(`
    INSERT INTO provenance_events
      (id, project_id, timestamp, actor_type, actor_id, action, component, metadata, prev_hash, entry_hash)
    VALUES
      (@id, @projectId, @timestamp, @actorType, @actorId, @action, @component, @metadata, @prevHash, @entryHash)
  `);

  const headStmt = db.prepare(`
    SELECT entry_hash AS entryHash
    FROM provenance_events
    WHERE project_id = ?
    ORDER BY seq DESC
    LIMIT 1
  `);

  const selectStmt = db.prepare(`
    SELECT id, project_id as projectId, timestamp, actor_type as actorType,
           actor_id as actorId, action, component, metadata,
           prev_hash as prevHash, entry_hash as entryHash
    FROM provenance_events
    WHERE project_id = ?
    ORDER BY seq ASC
  `);
```

Replace the `addEvent` function with:

```js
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
    // Read the project's current chain head, then link this event to it.
    // Node is single-threaded and node:sqlite's DatabaseSync is synchronous, so
    // this read-then-insert cannot interleave with another addEvent call in
    // this single-process server. A multi-writer deployment would need a
    // transaction or a serialized writer.
    const head = headStmt.get(projectId);
    const prevHash = head ? head.entryHash : null;
    const entryHash = computeEntryHash(event, prevHash);
    insertStmt.run({ ...event, metadata: JSON.stringify(metadata), prevHash, entryHash });
    return { ...event, prevHash, entryHash };
  }
```

Leave `getEvents`, `humanContributionPct`, and `computeHumanContributionPct` as they are — `getEvents` already maps `selectStmt.all(...)` and will now carry the aliased `prevHash`/`entryHash` through automatically.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/provenanceService.test.js --root server`
Expected: PASS (all existing cases plus the 3 new ones).

- [ ] **Step 5: Commit**

```bash
git add server/db/schema.sql server/services/provenanceService.js server/test/provenanceService.test.js
git commit -m "feat(server): hash-chain provenance events on write"
```

---

### Task 3: verifyChain (integrity + linkage, tamper detection)

**Files:**
- Modify: `server/services/provenanceService.js`
- Test: `server/test/provenanceService.test.js` (add cases)

**Interfaces:**
- Consumes: `computeEntryHash` (Task 1), chained `getEvents` (Task 2).
- Produces: `verifyChain(projectId)` → `{ valid: boolean, length: number, brokenAt: string | null }`. Detects content edits (recomputed hash ≠ stored hash) and deletes/reorders (stored `prevHash` ≠ prior event's stored `entryHash`). `brokenAt` = `id` of the first failing event.

- [ ] **Step 1: Write the failing test**

Add these cases inside `describe('provenanceService', ...)` in `server/test/provenanceService.test.js`:

```js
  it('verifyChain returns valid for an untampered chain', () => {
    service.addEvent({ projectId: 'ok', actorType: 'human', action: 'a' });
    service.addEvent({ projectId: 'ok', actorType: 'ai', action: 'b' });
    expect(service.verifyChain('ok')).toEqual({ valid: true, length: 2, brokenAt: null });
  });

  it('verifyChain treats an empty project as valid', () => {
    expect(service.verifyChain('none')).toEqual({ valid: true, length: 0, brokenAt: null });
  });

  it('verifyChain detects a mutated event', () => {
    const target = service.addEvent({ projectId: 'mut', actorType: 'human', action: 'a' });
    service.addEvent({ projectId: 'mut', actorType: 'ai', action: 'b' });
    // Tamper directly in the DB: flip actor_type to another allowed value.
    db.prepare("UPDATE provenance_events SET actor_type = 'ai' WHERE id = ?").run(target.id);
    const result = service.verifyChain('mut');
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe(target.id);
  });

  it('verifyChain detects a deleted event via broken linkage', () => {
    service.addEvent({ projectId: 'del', actorType: 'human', action: 'a' });
    const mid = service.addEvent({ projectId: 'del', actorType: 'ai', action: 'b' });
    const last = service.addEvent({ projectId: 'del', actorType: 'human', action: 'c' });
    db.prepare('DELETE FROM provenance_events WHERE id = ?').run(mid.id);
    const result = service.verifyChain('del');
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe(last.id);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/provenanceService.test.js --root server`
Expected: FAIL — the new cases fail because `service.verifyChain` is not a function.

- [ ] **Step 3: Write minimal implementation**

In `server/services/provenanceService.js`, add this function after `computeHumanContributionPct` and before the `return`:

```js
  // Re-walk the project's chain and confirm each event both hashes to its
  // stored entry_hash (content integrity) and points at the prior event's
  // stored entry_hash (linkage). The first failure's event id is brokenAt.
  function verifyChain(projectId) {
    const events = getEvents(projectId);
    let expectedPrev = null;
    for (const event of events) {
      if (event.prevHash !== expectedPrev) {
        return { valid: false, length: events.length, brokenAt: event.id };
      }
      if (computeEntryHash(event, event.prevHash) !== event.entryHash) {
        return { valid: false, length: events.length, brokenAt: event.id };
      }
      expectedPrev = event.entryHash;
    }
    return { valid: true, length: events.length, brokenAt: null };
  }
```

Update the return statement to export it:

```js
  return { addEvent, getEvents, humanContributionPct, computeHumanContributionPct, verifyChain };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/provenanceService.test.js --root server`
Expected: PASS (all cases including the 4 new ones).

- [ ] **Step 5: Commit**

```bash
git add server/services/provenanceService.js server/test/provenanceService.test.js
git commit -m "feat(server): verifyChain detects mutated and deleted events"
```

---

### Task 4: verify route

**Files:**
- Modify: `server/routes/provenance.js`
- Test: `server/test/provenance.route.test.js` (add cases)

**Interfaces:**
- Consumes: `provenanceService.verifyChain(projectId)` (Task 3).
- Produces: `GET /api/provenance/:projectId/verify` → 200 with the verify result object.

- [ ] **Step 1: Write the failing test**

Add these cases inside `describe('provenance routes', ...)` in `server/test/provenance.route.test.js`:

```js
  it('GET /:projectId/verify returns a valid result for an untampered chain', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ valid: true, length: 1, brokenAt: null });
  });

  it('GET /:projectId/verify reflects tampering with the stored ledger', async () => {
    const db = createDb(':memory:');
    const app = createApp({ db });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    db.prepare("UPDATE provenance_events SET action = 'HACKED' WHERE project_id = 'p1'").run();
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(false);
    expect(res.body.brokenAt).toBeTypeOf('string');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/provenance.route.test.js --root server`
Expected: FAIL — the verify route does not exist, so the untampered case gets a 404 JSON body (`{ valid: true, ... }` assertion fails) and the tamper case's `res.body.valid` is `undefined`.

- [ ] **Step 3: Write minimal implementation**

In `server/routes/provenance.js`, add this route inside `createProvenanceRouter`, immediately after the existing `router.get('/:projectId', ...)` handler:

```js
  router.get('/:projectId/verify', (req, res) => {
    res.status(200).json(provenanceService.verifyChain(req.params.projectId));
  });
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/provenance.route.test.js --root server`
Expected: PASS (existing cases plus the 2 new ones).

- [ ] **Step 5: Commit**

```bash
git add server/routes/provenance.js server/test/provenance.route.test.js
git commit -m "feat(server): add GET /api/provenance/:projectId/verify route"
```

---

### Task 5: client verifyProvenance + integrity badge

**Files:**
- Modify: `client/src/lib/apiClient.js`
- Modify: `client/src/lib/apiClient.test.js` (add case)
- Modify: `client/src/pages/ProvenanceLedger.jsx`
- Modify: `client/src/pages/ProvenanceLedger.test.jsx` (update mock + add cases)

**Interfaces:**
- Consumes: `GET /api/provenance/:projectId/verify` (Task 4).
- Produces: `verifyProvenance(projectId)` → resolves `{ valid, length, brokenAt }`; ProvenanceLedger renders a `role="status"` badge reflecting it.

- [ ] **Step 1: Write the failing apiClient test**

Add this case inside `describe('apiClient', ...)` in `client/src/lib/apiClient.test.js`, and update the import on line 2:

```js
import { generateBrief, getProvenance, verifyProvenance } from './apiClient.js';
```

```js
  it('verifyProvenance GETs the verify endpoint and resolves the result', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ valid: true, length: 2, brokenAt: null }),
    });
    const result = await verifyProvenance('p1');
    expect(result).toEqual({ valid: true, length: 2, brokenAt: null });
    expect(global.fetch).toHaveBeenCalledWith('/api/provenance/p1/verify');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/apiClient.test.js --root client`
Expected: FAIL — `verifyProvenance` is not exported (import is `undefined`, call throws).

- [ ] **Step 3: Implement verifyProvenance**

Append to `client/src/lib/apiClient.js`:

```js
export async function verifyProvenance(projectId) {
  const res = await fetch(`${BASE}/provenance/${projectId}/verify`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to verify provenance');
  return json;
}
```

- [ ] **Step 4: Run the apiClient test to verify it passes**

Run: `npx vitest run src/lib/apiClient.test.js --root client`
Expected: PASS (existing cases plus the new one).

- [ ] **Step 5: Write the failing ProvenanceLedger badge tests**

Replace the entire contents of `client/src/pages/ProvenanceLedger.test.jsx` with:

```jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import ProvenanceLedger from './ProvenanceLedger.jsx';
import { getProvenance, verifyProvenance } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
  verifyProvenance: vi.fn(),
}));

describe('ProvenanceLedger', () => {
  beforeEach(() => {
    getProvenance.mockReset();
    verifyProvenance.mockReset();
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
  });

  it('loads and displays events and contribution pct', async () => {
    getProvenance.mockResolvedValue({
      events: [{ id: 'e1', actorType: 'human', action: 'edit', component: 'brief' }],
      humanContributionPct: 100,
    });
    verifyProvenance.mockResolvedValue({ valid: true, length: 1, brokenAt: null });

    render(<ProvenanceLedger />);

    await waitFor(() => expect(screen.getByTestId('human-pct')).toHaveTextContent('100% Human'));
    expect(screen.getAllByTestId('provenance-event')).toHaveLength(1);
  });

  it('shows a verified badge when the ledger is intact', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
    verifyProvenance.mockResolvedValue({ valid: true, length: 3, brokenAt: null });

    render(<ProvenanceLedger />);

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Ledger verified (3 events)')
    );
  });

  it('shows a tampering badge naming the broken event', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
    verifyProvenance.mockResolvedValue({ valid: false, length: 3, brokenAt: 'evt-42' });

    render(<ProvenanceLedger />);

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Tampering detected at event evt-42')
    );
  });
});
```

- [ ] **Step 6: Run the badge tests to verify they fail**

Run: `npx vitest run src/pages/ProvenanceLedger.test.jsx --root client`
Expected: FAIL — `verifyProvenance` isn't called by the component and no `role="status"` badge is rendered.

- [ ] **Step 7: Implement the badge in ProvenanceLedger.jsx**

Replace the entire contents of `client/src/pages/ProvenanceLedger.jsx` with:

```jsx
import { useEffect, useState } from 'react';
import { getProvenance, verifyProvenance } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

export default function ProvenanceLedger() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { events, humanContributionPct, setProvenance } = useProvenanceStore();
  const [error, setError] = useState(null);
  const [verification, setVerification] = useState(null);

  useEffect(() => {
    getProvenance(activeProject.id)
      .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
      .catch((err) => setError(err.message));
    // Integrity is a separate concern from loading the events; a verify failure
    // must not blank the ledger, so it has its own swallowed catch.
    verifyProvenance(activeProject.id)
      .then(setVerification)
      .catch(() => {});
  }, [activeProject.id, setProvenance]);

  return (
    <div className="p-8">
      <h1 className="text-xl font-bold mb-4">Provenance Ledger</h1>
      {error && <div role="alert">{error}</div>}
      {verification && (
        <div
          role="status"
          className={`mb-4 font-bold ${verification.valid ? 'text-green-600' : 'text-red-600'}`}
        >
          {verification.valid
            ? `✓ Ledger verified (${verification.length} events)`
            : `✗ Tampering detected at event ${verification.brokenAt}`}
        </div>
      )}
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

- [ ] **Step 8: Run the client suite to verify it passes**

Run: `npm run test -w client`
Expected: PASS (all client tests, including the 3 ProvenanceLedger cases and the new apiClient case).

- [ ] **Step 9: Commit**

```bash
git add client/src/lib/apiClient.js client/src/lib/apiClient.test.js client/src/pages/ProvenanceLedger.jsx client/src/pages/ProvenanceLedger.test.jsx
git commit -m "feat(client): show provenance ledger integrity badge"
```

---

## Final Verification

- [ ] Run the full monorepo suite: `npm test`. Expected: all server and client tests green (existing 40 plus the new hashChain, chaining, verifyChain, verify-route, and badge tests).
- [ ] Manual smoke (optional): delete any local `server/storyforge.db`, start the server and client, open the Provenance Ledger, confirm the ✓ badge, then `UPDATE provenance_events SET actor_type='ai' WHERE ...` in the DB and refresh to see the ✗ badge naming the broken event.

## Notes for the Implementer

- **Delete the stale dev DB before running the server** (`server/storyforge.db`, if present). `CREATE TABLE IF NOT EXISTS` will not add the new columns to an existing table. Tests use `:memory:` and are unaffected.
- **Do not** wrap `node:crypto` in `createRequire`; only `node:sqlite` needs that workaround (in `db.js`).
- Keep the honest-claim wording: badges/comments say tamper-*evident*, never tamper-*proof*.
