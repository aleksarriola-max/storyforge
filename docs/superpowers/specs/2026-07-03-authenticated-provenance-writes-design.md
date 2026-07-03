# Authenticated Provenance Writes — Design

**Date:** 2026-07-03
**Status:** Approved (design), pending implementation plan
**Component:** Server auth layer + provenance/brief write routes + client write calls
**Builds on:** 2026-07-01 hash-chained ledger, 2026-07-02 signed export

---

## Problem

The provenance metric ("% human") is forgeable. `POST /api/provenance/:projectId`
reads `actorType` and `actorId` straight from the request body, so anyone can
POST `{ actorType: 'human', actorId: 'anyone' }` and inflate the human-
contribution percentage — the exact number the product presents as its
authorship claim. Neither the hash chain nor the signature defends against this:
both faithfully record and sign a forged event. Integrity of *what was written*
is not integrity of *who was allowed to write it*.

This cycle makes provenance writes **attributable and unforgeable server-side**:
a write requires a valid bearer token, and the server derives the actor from the
authenticated principal, ignoring any actor identity claimed in the body.

## Goals (this cycle)

1. A write to the ledger requires a valid bearer token; unauthenticated writes
   are rejected with 401.
2. `POST /api/provenance/:projectId` logs the event as `actorType: 'human'`,
   `actorId: <authenticated user id>` — the body can no longer set actor type or
   identity. A forged `actorType: 'ai'`/impersonated `actorId` in the body has
   no effect.
3. `POST /api/brief/generate` also requires a valid token (consistent "writes
   need a known principal"), while continuing to log its `ai` event server-side.
4. All reads (`GET /provenance`, `/verify`, `/certificate`) remain public.

## Non-Goals (explicitly deferred)

- **Certificate-to-identity binding.** The exported certificate still carries
  the *server's* signing key; this cycle does not bind it to a real-world user.
  Per-user signing keys or a CA is a later cycle.
- **Account lifecycle.** No registration, passwords, password reset, or login
  UI. Tokens are provisioned out of band (env/config).
- **Authorization/roles.** No role-based permissions; every valid token may
  write. The principal carries a display `name` but no role gate.
- **Session management / refresh / expiry.** Tokens are static bearer secrets
  for this slice.

## Honest Caveat (code comments + spec)

Bearer tokens make writes attributable **to the holder of a token**, verified by
the server. They do not, by themselves, prove the token holder's real-world
identity, and they are only as secret as the transport (use HTTPS in
production). A leaked token impersonates its user until rotated. This is
server-side write attribution, not identity attestation — the same honesty
boundary the signing cycle drew.

---

## Components and Interfaces

| Unit | Responsibility | Depends on |
|---|---|---|
| `server/services/authService.js` | `loadUserStore()` → `Map<tokenHash, principal>`; `resolvePrincipal(userStore, token)` → `{ id, name } \| null` | `node:crypto` |
| `server/middleware/requireAuth.js` | `requireAuth(userStore)` → Express middleware setting `req.user` or responding 401 | authService |
| `server/routes/provenance.js` | `POST /:projectId` gains `requireAuth`; forces `actorType:'human'`, `actorId:req.user.id` | requireAuth |
| `server/routes/brief.js` | `POST /generate` gains `requireAuth` | requireAuth |
| `server/app.js` | `createApp({ db, signingService, userStore } = {})` — `userStore` optional, defaults to `loadUserStore()`; injected into both write routers | authService |
| `client/src/lib/authToken.js` | Exposes the current dev bearer token (stand-in for the logged-in user) | — |
| `client/src/lib/apiClient.js` | Attaches `Authorization: Bearer <token>` to write calls | authToken |

### Token model

- A token is an opaque secret string. The store never holds plaintext tokens:
  it keys on `sha256(token)` → `{ id, name }`. `resolvePrincipal` hashes the
  presented token and looks it up.
- `loadUserStore()` reads `AUTH_TOKENS` (a JSON array of
  `{ token, id, name }`); if unset, it seeds a dev set (e.g. Ana Reyes, Marco
  Lim) and logs a warning that dev tokens are in use — suppressed under
  `NODE_ENV=test` (mirrors the signing-key pattern). Tests inject a userStore
  built from known tokens, never touching env.
- Raw-string comparisons (if any) use `crypto.timingSafeEqual`; the primary
  lookup is by hash, which avoids per-character timing leaks.

### Auth middleware contract

`requireAuth(userStore)` returns `(req, res, next) => …` that:
- Reads the `Authorization` header; requires the `Bearer ` scheme.
- Resolves the principal via `resolvePrincipal`. On success sets
  `req.user = { id, name }` and calls `next()`.
- On a missing/malformed header or unknown token, responds
  `401 { error: 'authentication required' }` and does not call `next()`.

---

## Data Flow

**Authenticated human write:** client sends `POST /provenance/:projectId` with
`Authorization: Bearer <token>` and a body of `{ action, component, metadata }`.
`requireAuth` resolves `req.user`. The handler calls `provenanceService.addEvent`
with `actorType: 'human'`, `actorId: req.user.id`, and the body's
`action`/`component`/`metadata`. The body's `actorType`/`actorId` are never
read. A hash-chained, later-signable event is created, attributed to the
authenticated user.

**Authenticated AI generation:** `POST /brief/generate` requires a token; on
success it runs generation and logs the `ai` event exactly as today
(`actorId: <model>`). Unauthenticated callers get 401 before any generation
runs.

**Reads:** unchanged and unauthenticated.

## Error Handling

- Missing/omitted `AUTH_TOKENS` → dev seed + warning (never crash), suppressed
  under test.
- Malformed `AUTH_TOKENS` JSON → log an error and fall back to the dev seed.
- Missing/malformed `Authorization` header or unknown token → 401 with a JSON
  error; no state change, no generation.
- The central error handler and 404 handler remain intact and last.

---

## Testing (TDD throughout)

**authService:**
- `resolvePrincipal` returns the principal for a known token, `null` for an
  unknown token, `null` for `undefined`/empty.
- The store keys on the token hash, not plaintext (a store built from a token
  resolves that token but not a different one).

**requireAuth middleware:**
- No `Authorization` header → 401, `next` not called.
- `Authorization` without `Bearer ` scheme → 401.
- Unknown token → 401.
- Valid token → `req.user` set to the principal, `next` called.

**provenance route (the anti-forge crux):**
- `POST /:projectId` without a token → 401.
- With a valid token, a body claiming `{ actorType: 'ai', actorId: 'someoneelse',
  action: 'edit' }` → 201, and the stored event is `actorType: 'human'`,
  `actorId: <authenticated id>` (the body's actorType/actorId ignored).
- `humanContributionPct` reflects the authenticated human event.

**brief route:**
- `POST /generate` without a token → 401 (and no provenance event written).
- With a valid token → 200, logs the `ai` event as before.

**reads:**
- `GET /provenance/:id`, `/verify`, `/certificate` succeed with no token.

**client:**
- `apiClient` write calls include the `Authorization: Bearer` header; read calls
  do not.

**Regression (load-bearing — this is the bulk of the work's risk):** adding
auth breaks every existing test that POSTs to `/brief/generate` or
`/provenance/:id` (they span `brief.route`, `provenance.route`, `integration`,
and the signing-cycle route tests). The plan must, in the same task that adds
the middleware, provide a shared test helper — a known token + a `createApp`
called with an injected `userStore` built from it — and update every existing
write-endpoint call to send `Authorization: Bearer <known token>`. Read tests
and non-route tests are untouched. The suite must be green at the end of that
task, not left red for a later one.

---

## Success Criteria

- A client cannot create a `human` provenance event it is not authenticated for,
  and cannot attribute an event to another user or to `ai`/`system` via the
  public write endpoint.
- Both write endpoints reject unauthenticated requests with 401; all reads stay
  public.
- No new runtime dependency (auth built on `node:crypto`); the honest caveat
  (write attribution, not identity attestation) is documented; no existing test
  regresses after the token-in-write-tests update.
