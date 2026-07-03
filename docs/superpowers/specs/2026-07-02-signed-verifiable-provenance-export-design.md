# Signed, Verifiable Provenance Export — Design

**Date:** 2026-07-02
**Status:** Approved (design), pending implementation plan
**Component:** Server provenance layer + Provenance Ledger UI
**Builds on:** 2026-07-01 tamper-evident (hash-chained) provenance ledger

---

## Problem

The hash chain makes the ledger tamper-**evident**: any edit that doesn't
recompute the whole chain is detectable. But an actor with full database write
access can edit a row and re-derive every downstream hash, producing a
valid-looking chain. The previous cycle documented this as a deliberate,
deferred gap.

This cycle closes it *for the offline-snapshot threat*. A server-held Ed25519
private key signs the chain head. Someone who obtains a database dump and edits
it — recomputing the whole hash chain — cannot forge the signature without the
private key, so the tampering is detectable. A downloadable, self-contained
**certificate** lets a third party verify a project's provenance **offline**,
with no StoryForge instance running, using the public key embedded in the
certificate.

**Scope of the guarantee (read before over-reading Goal 1).** The offline
verifier checks the signature against the certificate's *own embedded* public
key, so it proves the certificate is internally self-consistent and unmodified
since signing — it does **not**, by itself, prove the certificate came from
StoryForge. That only holds when the verifier obtains StoryForge's public key
through a trusted channel and rejects a non-matching embedded key. And because
the live server re-signs whatever is currently in its database on every
request, signing does **not** defend against an attacker who controls the
server/DB at signing time (they can recompute the chain and get a fresh
signature). Signing's real gain over the bare hash chain is (a) third-party
*offline* verification of a downloaded snapshot and (b) detection of edits made
to that snapshot after download. The shipped `disclaimer` and UI copy scope the
claim to exactly this; nothing user-facing may overstate it.

## Goals (this cycle)

1. Sign the chain head with an Ed25519 key; expose the signature and public key
   from the verify endpoint.
2. Produce a downloadable certificate (JSON) that embeds the full event list,
   the chain head, the signature, and the public key — independently verifiable.
3. Provide a pure, standalone certificate verifier (recompute chain + check
   signature) reused by both the server and any offline third party.
4. Surface "signed" state and a certificate download in the UI.

## Non-Goals (explicitly deferred)

- **Real C2PA embedding.** No `c2pa-node`, no embedding a manifest into an
  exported asset file, no CAI-registered certificate. That is a later cycle.
- **Identity / PKI trust chain.** The keypair is server-generated or
  operator-supplied; nothing attests *who* the key-holder is.
- **Auth / blocking forged writes (#6)** and the **edit-intensity metric (#2)**
  remain out of scope.

## Honest Caveat (must appear in code comments, the certificate, and UI copy)

A server-generated keypair proves "this ledger was signed by the holder of this
public key and has not changed since signing." It does **not** establish the
holder's identity — there is no certificate authority or trust chain. The claim
is *cryptographically verifiable integrity and authenticity relative to a known
public key*, never *identity vouched by a trusted authority*. Identity
attestation is the deferred real-C2PA cycle. No copy may overstate this.

---

## Cryptographic Choices

- **Ed25519** via `node:crypto` (`generateKeyPairSync('ed25519')`,
  `crypto.sign(null, data, privateKey)`, `crypto.verify(null, data, publicKey, sig)`).
  Chosen over RSA for small signatures, modern defaults, and no parameter
  tuning. `node:crypto` imports normally under Vitest (already used for
  `randomUUID`/`createHash`) — no `createRequire` workaround.
- The **signed payload** is the chain head string: the last event's `entry_hash`,
  or the fixed sentinel `'EMPTY'` for a project with no events. Signing the head
  transitively commits to the whole chain (each `entry_hash` folds in all prior
  events).
- Signatures are base64-encoded strings. Public keys are SPKI PEM strings.

## Key Management

- `loadOrCreateKeyPair()`:
  - If `PROVENANCE_SIGNING_KEY` (PKCS8 PEM private) and
    `PROVENANCE_PUBLIC_KEY` (SPKI PEM public) env vars are both set, load them.
  - Otherwise generate an ephemeral Ed25519 pair at startup and log a warning
    that signatures won't persist across restarts (dev convenience).
- The keypair is created once at app construction and injected into the signing
  service, so it is stable for the process lifetime and fully injectable in
  tests (tests pass a fixed generated pair — never touch env or disk).

---

## Components and Interfaces

| Unit | Responsibility | Depends on |
|---|---|---|
| `server/services/hashChain.js` (extend) | Add pure `walkChain(events)` → `{ valid, length, brokenAt }` (the integrity+linkage walk). `provenanceService.verifyChain` is refactored to call it instead of duplicating the loop, so the server and the offline verifier share one implementation. | `node:crypto` |
| `server/services/signingService.js` | `createSigningService(keyPair)` → `{ sign(head), verify(head, sig, publicKey), publicKeyPem }`; module also exports `loadOrCreateKeyPair()` | `node:crypto` |
| `server/services/verifyCertificate.js` | Pure `verifyCertificate(certificate)` → `{ valid, chainValid, signatureValid, brokenAt }`; runs `walkChain(certificate.events)`, re-derives the head, checks the signature against the certificate's public key | `hashChain` (`walkChain`), `node:crypto` |
| `server/services/provenanceService.js` | New `chainHead(projectId)` → head string (last `entry_hash` or `'EMPTY'`); new `buildCertificate(projectId, signingService)` → certificate object | existing chain, signingService |
| `server/routes/provenance.js` | `verify` route adds `signature`/`publicKey`; new `GET /:projectId/certificate` | provenanceService, signingService |
| `server/app.js` | Build keypair + signingService once, inject into the provenance router | signingService |
| `client/src/lib/apiClient.js` | `getCertificate(projectId)` | fetch |
| `client/src/pages/ProvenanceLedger.jsx` | "Signed" indicator + "Download signed certificate" button | apiClient |

### Certificate shape

```json
{
  "projectId": "meridian-2025-001",
  "generatedAt": "2026-07-02T12:00:00.000Z",
  "algorithm": "ed25519",
  "events": [ { "id": "...", "projectId": "...", "timestamp": "...",
               "actorType": "...", "actorId": "...", "action": "...",
               "component": "...", "metadata": {...},
               "prevHash": "...", "entryHash": "..." } ],
  "chainHead": "<last entryHash or 'EMPTY'>",
  "signature": "<base64 ed25519 signature over chainHead>",
  "publicKey": "<SPKI PEM>",
  "disclaimer": "Verifiable relative to the embedded public key only; the key-holder's identity is not attested."
}
```

### verify endpoint additions

`GET /api/provenance/:projectId/verify` returns, in addition to the existing
`{ valid, length, brokenAt }`:
- `chainHead`: the head string.
- `signature`: base64 signature over the head.
- `publicKey`: SPKI PEM.
- `signatureValid`: boolean (server re-verifies its own signature; always true
  in normal operation, present for symmetry and to catch key misconfiguration).

---

## Data Flow

**Sign + verify (endpoint):** client GETs `/verify` → route calls
`verifyChain` (integrity/linkage, unchanged) and `chainHead`, signs the head,
re-verifies, returns the combined object. The badge shows verified + signed.

**Export + offline verify:** client GETs `/certificate` → route builds the
certificate (events + head + signature + public key) → downloads as JSON. A
third party runs `verifyCertificate(cert)` (the pure module, shippable
standalone): it recomputes each event's hash and linkage from the certificate's
own event list, re-derives the head, and verifies the signature against the
certificate's own public key. `valid` is `chainValid && signatureValid`.
Mutating any event in the certificate JSON breaks `chainValid`; swapping the
signature or public key breaks `signatureValid`.

## Error Handling

- Missing/invalid env keys that fail to load → fall through to ephemeral
  generation with a logged warning; never crash on boot.
- `verifyCertificate` on a malformed certificate (missing fields) returns
  `{ valid: false, chainValid: false, signatureValid: false, brokenAt: null }`
  rather than throwing.
- `crypto.verify` on a malformed signature/key returns false (wrapped in
  try/catch inside the verifier), not an exception.

---

## Testing (TDD throughout)

**signingService:**
- Sign a head then verify with the same public key → true.
- Verify a *different* head against the signature → false.
- `loadOrCreateKeyPair` returns a usable pair when env is unset (ephemeral).

**verifyCertificate (pure, the crux):**
- A well-formed certificate from a real chain verifies:
  `{ valid: true, chainValid: true, signatureValid: true, brokenAt: null }`.
- Mutating one event's `action` in the certificate → `chainValid: false`,
  `valid: false`, `brokenAt` = that event id.
- Replacing the `signature` with garbage → `signatureValid: false`,
  `valid: false`.
- A certificate whose `publicKey` doesn't match the signer → `signatureValid: false`.
- Empty-project certificate (head `'EMPTY'`, no events) → valid.
- Malformed certificate (missing `events`) → all-false, no throw.

**provenanceService:**
- `chainHead` returns the last event's `entryHash`; `'EMPTY'` for no events.
- `buildCertificate` returns the shape above with a signature that
  `verifyCertificate` accepts.

**provenance route:**
- `/verify` now includes `signature`, `publicKey`, `chainHead`,
  `signatureValid: true` for a real chain.
- `GET /:projectId/certificate` returns a certificate that `verifyCertificate`
  accepts; integration: mutate a row via raw SQL after export is NOT possible
  (export is a snapshot) — instead, mutate the returned certificate JSON and
  confirm `verifyCertificate` rejects it.

**client:**
- `getCertificate` GETs the certificate endpoint and resolves the JSON.
- ProvenanceLedger shows a "Signed" indicator when `/verify` returns
  `signatureValid: true`, and renders a working download button.

**Regression:** all existing 59 tests stay green; verify-endpoint additions are
additive (existing assertions on `valid/length/brokenAt` still hold).

---

## Success Criteria

- The chain head is signed; an attacker who recomputes the chain cannot produce
  a signature that validates against the server's public key.
- A downloaded certificate verifies offline via the pure `verifyCertificate`,
  and any edit to the certificate's events or signature is rejected with the
  correct failure flag.
- The identity caveat appears in code comments, the certificate `disclaimer`,
  and UI copy; nothing claims identity attestation or real C2PA.
- No new runtime dependency is added (built entirely on `node:crypto`); no
  existing test regresses.
