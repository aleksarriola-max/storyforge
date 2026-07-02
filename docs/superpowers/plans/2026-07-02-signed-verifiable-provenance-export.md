# Signed, Verifiable Provenance Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ed25519-sign the provenance chain head and produce a downloadable certificate that a third party can verify offline, closing the tamper-proof gap the hash-chain cycle documented.

**Architecture:** A pure `walkChain` (extracted from `verifyChain`) is shared by the server and a new pure `verifyCertificate`. A signing service (built on `node:crypto` Ed25519) signs the chain head; the verify endpoint returns the signature + public key; a certificate endpoint returns a self-contained, offline-verifiable JSON document. The client shows a "signed" indicator and a download button.

**Tech Stack:** Node.js (ESM) + Express + `node:crypto` (Ed25519) + `node:sqlite` + Vitest/Supertest (server); React + Vitest + Testing Library (client). No new runtime dependencies.

## Global Constraints

- Signing is Ed25519 via `node:crypto`. Use named imports aliased to avoid shadowing: `import { generateKeyPairSync, sign as cryptoSign, verify as cryptoVerify, createPublicKey, createPrivateKey } from 'node:crypto'`. Do NOT use `createRequire` for `node:crypto` (that workaround is only for `node:sqlite`).
- Ed25519 sign/verify pass `null` as the algorithm argument: `cryptoSign(null, Buffer.from(String(head)), privateKey)` and `cryptoVerify(null, Buffer.from(String(head)), publicKeyObject, signatureBuffer)`.
- Signatures are base64 strings; public keys are SPKI PEM strings; private keys (env) are PKCS8 PEM strings.
- The signed payload is the chain head string: the last event's `entryHash`, or the literal `'EMPTY'` for a project with no events.
- `verifyCertificate(cert)` returns exactly `{ valid, chainValid, signatureValid, brokenAt }`. `valid === chainValid && signatureValid`. A malformed certificate (missing/`non-array` `events`) returns all-false with `brokenAt: null` and never throws.
- `walkChain(events)` returns exactly `{ valid, length, brokenAt }` (same shape the old inline `verifyChain` returned).
- Honest-claim rule: code comments, the certificate `disclaimer` field, and UI copy must say the certificate is verifiable relative to the embedded public key only, and that the key-holder's identity is NOT attested. Never claim identity attestation or "real C2PA".
- Ephemeral-key warning must be suppressed under tests: `if (process.env.NODE_ENV !== 'test') console.warn(...)` (Vitest sets `NODE_ENV=test`), keeping test output pristine.
- Additive only: the `/verify` endpoint gains fields but keeps `valid/length/brokenAt`; existing routes/tests stay green. All work is TDD.

---

### Task 1: Extract shared `walkChain`

**Files:**
- Modify: `server/services/hashChain.js`
- Modify: `server/services/provenanceService.js`
- Test: `server/test/hashChain.test.js` (add cases)

**Interfaces:**
- Consumes: existing `computeEntryHash(event, prevHash)`.
- Produces: `walkChain(events)` → `{ valid: boolean, length: number, brokenAt: string | null }`. `events` is an ordered array of `{ id, prevHash, entryHash, ...hashed fields }`. `provenanceService.verifyChain(projectId)` now delegates to it.

- [ ] **Step 1: Write the failing test**

Add to `server/test/hashChain.test.js` (append inside the file, after the existing `describe` blocks):

```js
import { walkChain } from '../services/hashChain.js';

describe('walkChain', () => {
  // Build a valid 2-event chain the way the service does, to feed walkChain.
  function chainOf(...partials) {
    const events = [];
    let prevHash = null;
    for (const p of partials) {
      const event = {
        id: p.id, projectId: 'p', timestamp: 't', actorType: p.actorType,
        actorId: null, action: p.action, component: null, metadata: {}, prevHash,
      };
      event.entryHash = computeEntryHash(event, prevHash);
      events.push(event);
      prevHash = event.entryHash;
    }
    return events;
  }

  it('returns valid for an intact chain', () => {
    const events = chainOf({ id: 'a', actorType: 'human', action: 'x' }, { id: 'b', actorType: 'ai', action: 'y' });
    expect(walkChain(events)).toEqual({ valid: true, length: 2, brokenAt: null });
  });

  it('returns valid for an empty array', () => {
    expect(walkChain([])).toEqual({ valid: true, length: 0, brokenAt: null });
  });

  it('flags an event whose content no longer matches its stored hash', () => {
    const events = chainOf({ id: 'a', actorType: 'human', action: 'x' }, { id: 'b', actorType: 'ai', action: 'y' });
    events[0].action = 'TAMPERED';
    expect(walkChain(events)).toEqual({ valid: false, length: 2, brokenAt: 'a' });
  });

  it('flags a broken link', () => {
    const events = chainOf({ id: 'a', actorType: 'human', action: 'x' }, { id: 'b', actorType: 'ai', action: 'y' });
    events[1].prevHash = 'wrong';
    expect(walkChain(events)).toEqual({ valid: false, length: 2, brokenAt: 'b' });
  });
});
```

Note: `computeEntryHash` is already imported at the top of this test file from Task-1-of-the-previous-cycle. If it is not, add `import { computeEntryHash } from '../services/hashChain.js';` at the top.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/hashChain.test.js --root server`
Expected: FAIL — `walkChain` is not exported.

- [ ] **Step 3: Write minimal implementation**

In `server/services/hashChain.js`, add this exported function at the end of the file:

```js
// Walk an ordered event array, checking each event both hashes to its stored
// entryHash (content integrity) and links to the prior event's entryHash
// (chain linkage). Pure: shared by provenanceService.verifyChain (server) and
// verifyCertificate (offline third-party). Returns the first failing event id.
export function walkChain(events) {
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

Then in `server/services/provenanceService.js`, update the hashChain import line:

```js
import { computeEntryHash, walkChain } from './hashChain.js';
```

and replace the entire `verifyChain` function body with a delegation:

```js
  function verifyChain(projectId) {
    return walkChain(getEvents(projectId));
  }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run --root server`
Expected: PASS — all server tests, including the new `walkChain` cases and the existing `verifyChain` cases (which now guard the refactor).

- [ ] **Step 5: Commit**

```bash
git add server/services/hashChain.js server/services/provenanceService.js server/test/hashChain.test.js
git commit -m "refactor(server): extract shared walkChain from verifyChain"
```

---

### Task 2: signingService (Ed25519 sign/verify + key loading)

**Files:**
- Create: `server/services/signingService.js`
- Test: `server/test/signingService.test.js`

**Interfaces:**
- Produces:
  - `loadOrCreateKeyPair()` → `{ privateKey: KeyObject, publicKey: KeyObject }`. Loads from `PROVENANCE_SIGNING_KEY`/`PROVENANCE_PUBLIC_KEY` PEM env vars if both present and valid; otherwise generates an ephemeral Ed25519 pair (warning suppressed under `NODE_ENV=test`).
  - `createSigningService(keyPair)` → `{ publicKeyPem: string, sign(head) → base64 string, verify(head, signatureB64, publicKeyPem?) → boolean }`. `verify` defaults `publicKeyPem` to this service's own key.
  - `verifySignature(head, signatureB64, publicKeyPem)` → boolean. Pure, standalone; returns false (never throws) on malformed input.

- [ ] **Step 1: Write the failing test**

Create `server/test/signingService.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { loadOrCreateKeyPair, createSigningService, verifySignature } from '../services/signingService.js';

describe('signingService', () => {
  it('signs a head and verifies its own signature', () => {
    const svc = createSigningService(loadOrCreateKeyPair());
    const sig = svc.sign('head-hash');
    expect(typeof sig).toBe('string');
    expect(svc.verify('head-hash', sig)).toBe(true);
  });

  it('fails to verify a signature against a different head', () => {
    const svc = createSigningService(loadOrCreateKeyPair());
    const sig = svc.sign('head-hash');
    expect(svc.verify('different-head', sig)).toBe(false);
  });

  it('exposes an SPKI PEM public key that verifySignature accepts', () => {
    const svc = createSigningService(loadOrCreateKeyPair());
    const sig = svc.sign('abc');
    expect(svc.publicKeyPem).toContain('BEGIN PUBLIC KEY');
    expect(verifySignature('abc', sig, svc.publicKeyPem)).toBe(true);
  });

  it('verifySignature returns false (no throw) on malformed input', () => {
    expect(verifySignature('abc', 'not-base64!!', 'not-a-pem')).toBe(false);
  });

  it('a signature does not verify under an unrelated key', () => {
    const a = createSigningService(loadOrCreateKeyPair());
    const b = createSigningService(loadOrCreateKeyPair());
    const sig = a.sign('abc');
    expect(verifySignature('abc', sig, b.publicKeyPem)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/signingService.test.js --root server`
Expected: FAIL — `../services/signingService.js` does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `server/services/signingService.js`:

```js
import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  createPublicKey,
  createPrivateKey,
} from 'node:crypto';

// Verify an Ed25519 signature (base64) over a head string against an SPKI PEM
// public key. Pure and standalone so an offline third party can reuse it.
// Returns false rather than throwing on any malformed input.
export function verifySignature(head, signatureB64, publicKeyPem) {
  try {
    const key = createPublicKey(publicKeyPem);
    return cryptoVerify(null, Buffer.from(String(head)), key, Buffer.from(signatureB64, 'base64'));
  } catch {
    return false;
  }
}

// Load an operator-supplied keypair from env, or generate an ephemeral one.
// The ephemeral warning is suppressed under tests to keep output pristine.
export function loadOrCreateKeyPair() {
  const privPem = process.env.PROVENANCE_SIGNING_KEY;
  const pubPem = process.env.PROVENANCE_PUBLIC_KEY;
  if (privPem && pubPem) {
    try {
      return { privateKey: createPrivateKey(privPem), publicKey: createPublicKey(pubPem) };
    } catch {
      // fall through to ephemeral generation
    }
  }
  if (process.env.NODE_ENV !== 'test') {
    console.warn(
      '[signingService] No PROVENANCE_SIGNING_KEY/PROVENANCE_PUBLIC_KEY set — ' +
        'generating an ephemeral Ed25519 keypair. Signatures will not persist across restarts.'
    );
  }
  return generateKeyPairSync('ed25519');
}

export function createSigningService({ privateKey, publicKey }) {
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  return {
    publicKeyPem,
    sign(head) {
      return cryptoSign(null, Buffer.from(String(head)), privateKey).toString('base64');
    },
    verify(head, signatureB64, publicKeyPemArg) {
      return verifySignature(head, signatureB64, publicKeyPemArg ?? publicKeyPem);
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/signingService.test.js --root server`
Expected: PASS (5 tests, no warnings in output).

- [ ] **Step 5: Commit**

```bash
git add server/services/signingService.js server/test/signingService.test.js
git commit -m "feat(server): add Ed25519 signing service"
```

---

### Task 3: verifyCertificate (pure offline verifier)

**Files:**
- Create: `server/services/verifyCertificate.js`
- Test: `server/test/verifyCertificate.test.js`

**Interfaces:**
- Consumes: `walkChain` (Task 1), `verifySignature` (Task 2).
- Produces: `verifyCertificate(certificate)` → `{ valid, chainValid, signatureValid, brokenAt }`. A certificate is `{ events, signature, publicKey, ... }`. Re-derives the head from `events` (last `entryHash` or `'EMPTY'`) and checks the signature over that derived head, so mutating events breaks the signature too.

- [ ] **Step 1: Write the failing test**

Create `server/test/verifyCertificate.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { createDb } from '../db/db.js';
import { createProvenanceService } from '../services/provenanceService.js';
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';
import { verifyCertificate } from '../services/verifyCertificate.js';

// Build a real certificate the way buildCertificate (Task 4) will, but inline
// here so this task doesn't depend on Task 4.
function makeCertificate({ mutate } = {}) {
  const service = createProvenanceService(createDb(':memory:'));
  const signing = createSigningService(loadOrCreateKeyPair());
  service.addEvent({ projectId: 'p', actorType: 'human', action: 'a' });
  service.addEvent({ projectId: 'p', actorType: 'ai', action: 'b' });
  const events = service.getEvents('p');
  const head = events[events.length - 1].entryHash;
  const cert = {
    projectId: 'p',
    events,
    chainHead: head,
    signature: signing.sign(head),
    publicKey: signing.publicKeyPem,
    algorithm: 'ed25519',
  };
  if (mutate) mutate(cert, signing);
  return cert;
}

describe('verifyCertificate', () => {
  it('accepts a well-formed certificate', () => {
    expect(verifyCertificate(makeCertificate())).toEqual({
      valid: true, chainValid: true, signatureValid: true, brokenAt: null,
    });
  });

  it('rejects a certificate with a mutated event (chain broken)', () => {
    const cert = makeCertificate({ mutate: (c) => { c.events[0].action = 'HACKED'; } });
    const result = verifyCertificate(cert);
    expect(result.chainValid).toBe(false);
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe(cert.events[0].id);
  });

  it('rejects a certificate with a garbage signature', () => {
    const cert = makeCertificate({ mutate: (c) => { c.signature = 'AAAA'; } });
    const result = verifyCertificate(cert);
    expect(result.signatureValid).toBe(false);
    expect(result.valid).toBe(false);
  });

  it('rejects a certificate signed by an unrelated key', () => {
    const cert = makeCertificate({
      mutate: (c) => { c.publicKey = createSigningService(loadOrCreateKeyPair()).publicKeyPem; },
    });
    expect(verifyCertificate(cert).signatureValid).toBe(false);
  });

  it('returns all-false without throwing on a malformed certificate', () => {
    expect(verifyCertificate({})).toEqual({
      valid: false, chainValid: false, signatureValid: false, brokenAt: null,
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/verifyCertificate.test.js --root server`
Expected: FAIL — `../services/verifyCertificate.js` does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `server/services/verifyCertificate.js`:

```js
import { walkChain } from './hashChain.js';
import { verifySignature } from './signingService.js';

// Verify a self-contained provenance certificate offline: re-walk its event
// chain, re-derive the head, and check the signature against the certificate's
// OWN embedded public key. Verifiable relative to that public key only — it
// does NOT attest the key-holder's identity.
export function verifyCertificate(certificate) {
  if (!certificate || !Array.isArray(certificate.events)) {
    return { valid: false, chainValid: false, signatureValid: false, brokenAt: null };
  }
  const chain = walkChain(certificate.events);
  const head = certificate.events.length
    ? certificate.events[certificate.events.length - 1].entryHash
    : 'EMPTY';
  const signatureValid = verifySignature(head, certificate.signature, certificate.publicKey);
  return {
    valid: chain.valid && signatureValid,
    chainValid: chain.valid,
    signatureValid,
    brokenAt: chain.brokenAt,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/verifyCertificate.test.js --root server`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add server/services/verifyCertificate.js server/test/verifyCertificate.test.js
git commit -m "feat(server): add pure offline verifyCertificate"
```

---

### Task 4: chainHead + buildCertificate

**Files:**
- Modify: `server/services/provenanceService.js`
- Test: `server/test/provenanceService.test.js` (add cases)

**Interfaces:**
- Consumes: `getEvents`, a `signingService` (Task 2), `verifyCertificate` (Task 3, in tests).
- Produces:
  - `chainHead(projectId)` → the last event's `entryHash`, or `'EMPTY'` if the project has no events.
  - `buildCertificate(projectId, signingService)` → `{ projectId, generatedAt, algorithm: 'ed25519', events, chainHead, signature, publicKey, disclaimer }`. `signature` is over `chainHead`; `publicKey` is `signingService.publicKeyPem`.

- [ ] **Step 1: Write the failing test**

Add to `server/test/provenanceService.test.js`. First add these imports at the top of the file (below the existing imports):

```js
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';
import { verifyCertificate } from '../services/verifyCertificate.js';
```

Then add these cases inside the `describe('provenanceService', ...)` block:

```js
  it('chainHead returns the last entryHash, or EMPTY for no events', () => {
    expect(service.chainHead('nothing')).toBe('EMPTY');
    const first = service.addEvent({ projectId: 'h', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'h', actorType: 'ai', action: 'b' });
    expect(service.chainHead('h')).toBe(second.entryHash);
    expect(service.chainHead('h')).not.toBe(first.entryHash);
  });

  it('buildCertificate produces a certificate verifyCertificate accepts', () => {
    const signing = createSigningService(loadOrCreateKeyPair());
    service.addEvent({ projectId: 'cert', actorType: 'human', action: 'a' });
    service.addEvent({ projectId: 'cert', actorType: 'ai', action: 'b' });
    const cert = service.buildCertificate('cert', signing);
    expect(cert.algorithm).toBe('ed25519');
    expect(cert.events).toHaveLength(2);
    expect(cert.chainHead).toBe(cert.events[1].entryHash);
    expect(cert.disclaimer).toMatch(/identity/i);
    expect(verifyCertificate(cert)).toEqual({
      valid: true, chainValid: true, signatureValid: true, brokenAt: null,
    });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/provenanceService.test.js --root server`
Expected: FAIL — `service.chainHead` / `service.buildCertificate` are not functions.

- [ ] **Step 3: Write minimal implementation**

In `server/services/provenanceService.js`, add these two functions after `verifyChain` and before the `return`:

```js
  function chainHead(projectId) {
    const events = getEvents(projectId);
    return events.length ? events[events.length - 1].entryHash : 'EMPTY';
  }

  // Snapshot the project's provenance as a self-contained, offline-verifiable
  // certificate: the full event list, the chain head, and an Ed25519 signature
  // over that head with the signer's public key. Verifiable relative to the
  // embedded public key only; the key-holder's identity is not attested.
  function buildCertificate(projectId, signingService) {
    const events = getEvents(projectId);
    const head = events.length ? events[events.length - 1].entryHash : 'EMPTY';
    return {
      projectId,
      generatedAt: new Date().toISOString(),
      algorithm: 'ed25519',
      events,
      chainHead: head,
      signature: signingService.sign(head),
      publicKey: signingService.publicKeyPem,
      disclaimer:
        'Verifiable relative to the embedded public key only; the key-holder’s identity is not attested.',
    };
  }
```

Update the return to export them:

```js
  return {
    addEvent,
    getEvents,
    humanContributionPct,
    computeHumanContributionPct,
    verifyChain,
    chainHead,
    buildCertificate,
  };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/provenanceService.test.js --root server`
Expected: PASS (all existing plus the 2 new cases).

- [ ] **Step 5: Commit**

```bash
git add server/services/provenanceService.js server/test/provenanceService.test.js
git commit -m "feat(server): add chainHead and buildCertificate to provenanceService"
```

---

### Task 5: verify-endpoint signature fields + certificate route + app wiring

**Files:**
- Modify: `server/routes/provenance.js`
- Modify: `server/app.js`
- Test: `server/test/provenance.route.test.js` (add cases)

**Interfaces:**
- Consumes: `provenanceService.verifyChain/chainHead/buildCertificate`, a `signingService` (Task 2).
- Produces:
  - `createProvenanceRouter({ provenanceService, signingService })` (adds a `signingService` dependency).
  - `GET /api/provenance/:projectId/verify` response gains `chainHead`, `signature`, `publicKey`, `signatureValid` (keeps `valid`, `length`, `brokenAt`).
  - `GET /api/provenance/:projectId/certificate` → 200 with the certificate object.
  - `createApp({ db, signingService } = {})` — `signingService` optional, defaults to `createSigningService(loadOrCreateKeyPair())`.

- [ ] **Step 1: Write the failing test**

Add to `server/test/provenance.route.test.js`. Add this import at the top (below the existing imports):

```js
import { verifyCertificate } from '../services/verifyCertificate.js';
```

Add these cases inside `describe('provenance routes', ...)`:

```js
  it('GET /:projectId/verify includes a valid signature and public key', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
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
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/certificate');
    expect(res.status).toBe(200);
    expect(verifyCertificate(res.body).valid).toBe(true);
  });

  it('a downloaded certificate fails verification once an event is altered', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    const { body: cert } = await request(app).get('/api/provenance/p1/certificate');
    cert.events[0].action = 'TAMPERED';
    expect(verifyCertificate(cert).valid).toBe(false);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/provenance.route.test.js --root server`
Expected: FAIL — `/verify` lacks `signatureValid`/`publicKey`; `/certificate` route returns the JSON 404 body, so `verifyCertificate(res.body).valid` is false where true is expected.

- [ ] **Step 3: Write minimal implementation**

In `server/routes/provenance.js`, change the function signature to accept `signingService`:

```js
export function createProvenanceRouter({ provenanceService, signingService }) {
```

Replace the existing `/:projectId/verify` handler with:

```js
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
```

In `server/app.js`, add the signing import below the existing imports:

```js
import { loadOrCreateKeyPair, createSigningService } from './services/signingService.js';
```

Change the signature and build the signing service, then pass it to the provenance router:

```js
export function createApp({ db, signingService } = {}) {
  const resolvedDb = db || createDb();
  const provenanceService = createProvenanceService(resolvedDb);
  const resolvedSigning = signingService || createSigningService(loadOrCreateKeyPair());
```

and update the provenance mount line:

```js
  app.use('/api/provenance', createProvenanceRouter({ provenanceService, signingService: resolvedSigning }));
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --root server`
Expected: PASS — full server suite green, including the 3 new route cases.

- [ ] **Step 5: Commit**

```bash
git add server/routes/provenance.js server/app.js server/test/provenance.route.test.js
git commit -m "feat(server): sign chain head in verify + add certificate route"
```

---

### Task 6: client — certificate download + signed indicator

**Files:**
- Modify: `client/src/lib/apiClient.js`
- Modify: `client/src/lib/apiClient.test.js` (add case)
- Modify: `client/src/pages/ProvenanceLedger.jsx`
- Modify: `client/src/pages/ProvenanceLedger.test.jsx` (update mock + add cases)

**Interfaces:**
- Consumes: `GET /:projectId/verify` (now with `signatureValid`) and `GET /:projectId/certificate` (Task 5).
- Produces: `getCertificate(projectId)` → resolves the certificate JSON; ProvenanceLedger shows a "Signed" indicator when the verify result is `valid && signatureValid`, and a "Download signed certificate" button.

- [ ] **Step 1: Write the failing apiClient test**

In `client/src/lib/apiClient.test.js`, update the import on line 2 to add `getCertificate`:

```js
import { generateBrief, getProvenance, verifyProvenance, getCertificate } from './apiClient.js';
```

Add this case inside `describe('apiClient', ...)`:

```js
  it('getCertificate GETs the certificate endpoint and resolves the JSON', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ projectId: 'p1', events: [] }) });
    const result = await getCertificate('p1');
    expect(result.projectId).toBe('p1');
    expect(global.fetch).toHaveBeenCalledWith('/api/provenance/p1/certificate');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/apiClient.test.js --root client`
Expected: FAIL — `getCertificate` is not exported.

- [ ] **Step 3: Implement getCertificate**

Append to `client/src/lib/apiClient.js`:

```js
export async function getCertificate(projectId) {
  const res = await fetch(`${BASE}/provenance/${projectId}/certificate`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to load certificate');
  return json;
}
```

- [ ] **Step 4: Run the apiClient test to verify it passes**

Run: `npx vitest run src/lib/apiClient.test.js --root client`
Expected: PASS.

- [ ] **Step 5: Write the failing ProvenanceLedger tests**

Replace the entire contents of `client/src/pages/ProvenanceLedger.test.jsx` with:

```jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ProvenanceLedger from './ProvenanceLedger.jsx';
import { getProvenance, verifyProvenance, getCertificate } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
  verifyProvenance: vi.fn(),
  getCertificate: vi.fn(),
}));

describe('ProvenanceLedger', () => {
  beforeEach(() => {
    getProvenance.mockReset();
    verifyProvenance.mockReset();
    getCertificate.mockReset();
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
  });

  it('loads and displays events and contribution pct', async () => {
    getProvenance.mockResolvedValue({
      events: [{ id: 'e1', actorType: 'human', action: 'edit', component: 'brief' }],
      humanContributionPct: 100,
    });
    verifyProvenance.mockResolvedValue({ valid: true, length: 1, brokenAt: null, signatureValid: true });

    render(<ProvenanceLedger />);

    await waitFor(() => expect(screen.getByTestId('human-pct')).toHaveTextContent('100% Human'));
    expect(screen.getAllByTestId('provenance-event')).toHaveLength(1);
  });

  it('shows a signed indicator when the ledger is verified and signed', async () => {
    verifyProvenance.mockResolvedValue({ valid: true, length: 3, brokenAt: null, signatureValid: true });

    render(<ProvenanceLedger />);

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Ledger verified (3 events)'));
    expect(screen.getByTestId('signed-indicator')).toHaveTextContent('Signed');
    // Honest-caveat copy must be visible, not just in the certificate/comments.
    expect(screen.getByTestId('signing-caveat')).toHaveTextContent(/does not attest/i);
  });

  it('shows a tampering badge naming the broken event', async () => {
    verifyProvenance.mockResolvedValue({ valid: false, length: 3, brokenAt: 'evt-42', signatureValid: true });

    render(<ProvenanceLedger />);

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Tampering detected at event evt-42')
    );
  });

  it('downloads a certificate when the button is clicked', async () => {
    verifyProvenance.mockResolvedValue({ valid: true, length: 1, brokenAt: null, signatureValid: true });
    getCertificate.mockResolvedValue({ projectId: 'meridian-2025-001', events: [] });
    // jsdom lacks URL.createObjectURL; stub it so the download handler runs.
    global.URL.createObjectURL = vi.fn(() => 'blob:stub');
    global.URL.revokeObjectURL = vi.fn();

    render(<ProvenanceLedger />);
    fireEvent.click(screen.getByText('Download signed certificate'));

    await waitFor(() => expect(getCertificate).toHaveBeenCalledWith('meridian-2025-001'));
  });
});
```

- [ ] **Step 6: Run the badge tests to verify they fail**

Run: `npx vitest run src/pages/ProvenanceLedger.test.jsx --root client`
Expected: FAIL — no `signed-indicator` element and no "Download signed certificate" button yet.

- [ ] **Step 7: Implement the indicator + download button**

Replace the entire contents of `client/src/pages/ProvenanceLedger.jsx` with:

```jsx
import { useEffect, useState } from 'react';
import { getProvenance, verifyProvenance, getCertificate } from '../lib/apiClient.js';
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

  async function handleDownloadCertificate() {
    const cert = await getCertificate(activeProject.id);
    const blob = new Blob([JSON.stringify(cert, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `storyforge-certificate-${activeProject.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="p-8">
      <h1 className="text-xl font-bold mb-4">Provenance Ledger</h1>
      {error && <div role="alert">{error}</div>}
      {verification && (
        <div className="mb-4 flex items-center gap-3">
          <div
            role="status"
            className={`font-bold ${verification.valid ? 'text-green-600' : 'text-red-600'}`}
          >
            {verification.valid
              ? `✓ Ledger verified (${verification.length} events)`
              : `✗ Tampering detected at event ${verification.brokenAt}`}
          </div>
          {verification.valid && verification.signatureValid && (
            <span data-testid="signed-indicator" className="text-teal-600 font-bold">
              🔏 Signed
            </span>
          )}
        </div>
      )}
      <button className="mb-2 underline text-blue-600" onClick={handleDownloadCertificate}>
        Download signed certificate
      </button>
      <p data-testid="signing-caveat" className="text-xs text-gray-500 mb-4">
        The signature verifies integrity relative to this server’s public key; it does not attest the
        signer’s identity.
      </p>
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
Expected: PASS — all client tests, including the signed-indicator and download cases.

- [ ] **Step 9: Commit**

```bash
git add client/src/lib/apiClient.js client/src/lib/apiClient.test.js client/src/pages/ProvenanceLedger.jsx client/src/pages/ProvenanceLedger.test.jsx
git commit -m "feat(client): certificate download + signed indicator"
```

---

## Final Verification

- [ ] Run the full monorepo suite: `npm test`. Expected: all server and client tests green (the existing 59 plus walkChain, signingService, verifyCertificate, chainHead/buildCertificate, route, and client cases).
- [ ] Manual smoke (optional): start server + client, open the Provenance Ledger, confirm "✓ Ledger verified" + "🔏 Signed", click "Download signed certificate", and confirm the downloaded JSON has `events`, `signature`, `publicKey`, and the identity `disclaimer`.

## Notes for the Implementer

- **No new dependencies.** Everything is `node:crypto`. If you find yourself reaching for a package, stop — the design forbids it.
- **Ed25519 quirk:** the algorithm argument to `sign`/`verify` is `null`, not a hash name. Passing a hash name throws.
- Keep the honest-claim wording: the certificate `disclaimer`, code comments, and the UI say verifiable-relative-to-this-key, identity-not-attested. Never "tamper-proof against all actors" or "real C2PA".
