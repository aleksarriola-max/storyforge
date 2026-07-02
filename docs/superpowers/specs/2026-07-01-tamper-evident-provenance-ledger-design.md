# Tamper-Evident Provenance Ledger — Design

**Date:** 2026-07-01
**Status:** Approved (design), pending implementation plan
**Component:** Server provenance layer + Provenance Ledger UI

---

## Problem

StoryForge's central claim is *provable, tamper-evident* provenance. The shipped
ledger is a plain append table (`provenance_events`): any row can be silently
edited, deleted, or reordered directly in SQLite and nothing detects it. The
product's flagship property does not actually exist yet.

This design adds the mechanism that earns the word "tamper-evident": a
**per-project hash chain** over the provenance events, plus a verification path
that reports whether a project's ledger is intact and, if not, where it first
broke.

## Goals (this cycle)

1. Every provenance event is cryptographically linked to the previous event in
   its project's chain, so any post-hoc edit/delete/reorder of stored rows is
   detectable by recomputation.
2. A verification API and a UI badge that surface ledger integrity, including
   the first point of divergence when tampering is present.
3. Zero change to existing caller contracts (the brief route, the provenance
   POST route, the client) beyond additive fields.

## Non-Goals (explicitly deferred to later cycles)

- **Blocking forged writes / authentication (#6).** A client can still POST a
  `human` event; this cycle does not authenticate writers. Detecting a forged
  *write* is a separate cycle that adds identity/auth.
- **Signing / externally verifiable export (C2PA).** We do not sign the chain
  head or produce a third-party-verifiable artifact here.
- **Real edit-intensity contribution metric (#2).** Out of scope.

## Honest Caveat (must appear in code comments and any UI copy)

A hash chain is tamper-**evident**, not tamper-**proof**. It detects any edit
made by someone who does *not* recompute the entire downstream chain. An actor
with full write access to the database could edit a row and re-derive every
subsequent hash, producing a valid-looking chain. Defending against *that*
requires signing the chain head with a key the tamperer does not hold, or
anchoring the head in an external append-only store — that is the deferred
signing cycle. This cycle's claim is precisely "detects after-the-fact edits
that don't recompute the chain," and no copy may overstate it.

---

## Data Model

Add two columns to `provenance_events` (in `server/db/schema.sql`):

```sql
prev_hash   TEXT,           -- entry_hash of the previous event in this
                            -- project's chain; NULL for the project's first event
entry_hash  TEXT NOT NULL   -- SHA-256 over canonical(this event) + prev_hash
```

- The chain is **per project_id**. Each project has an independent chain whose
  genesis event has `prev_hash = NULL`.
- Existing insertion order is already captured by the `seq` autoincrement PK;
  the chain links events in `seq` order within a project.

### Canonicalization (determinism is critical)

The hash input must be byte-identical on write and on re-verify. A dedicated
pure module `server/services/hashChain.js` provides:

- `canonicalize(event)` → a deterministic string built from a **fixed field
  order**: `id`, `projectId`, `timestamp`, `actorType`, `actorId`, `action`,
  `component`, followed by a **recursively key-sorted** JSON serialization of
  `metadata`. `null`/absent optional fields serialize to a fixed sentinel (empty
  string) so presence/absence is unambiguous.
- `computeEntryHash(event, prevHash)` → `sha256( (prevHash ?? '') + '\n' +
  canonicalize(event) )`, hex-encoded, using Node's built-in `node:crypto`.

Both are pure functions with no DB or time dependency, unit-tested in isolation.
`metadata` key-sorting is recursive so nested objects hash deterministically
regardless of insertion order.

---

## Write Path

`createProvenanceService(db).addEvent(...)` changes so that, per call:

1. Read the project's current chain head: the `entry_hash` of the row with the
   greatest `seq` for this `project_id` (or `null` if the project has no events).
2. Compute `entryHash = computeEntryHash(event, head)`.
3. Insert the event with `prev_hash = head` and `entry_hash = entryHash`.
4. Return the event object, now including `prevHash` and `entryHash`.

**Concurrency:** Node is single-threaded and `node:sqlite`'s `DatabaseSync` is
synchronous, so the head-read and insert within one `addEvent` call cannot
interleave with another call in this single-process MVP. This assumption is
documented in a code comment; a multi-process/multi-writer deployment would need
a transaction or serialized writer (noted as a future concern, not built now).

`getEvents` additionally returns `prevHash` and `entryHash` per event (additive;
existing consumers ignore them). `computeHumanContributionPct` and
`humanContributionPct(events)` are unchanged.

---

## Verify Path

New service method `verifyChain(projectId)`:

- Fetch the project's events in `seq` order.
- Walk them, maintaining a running expected `prevHash` (starting `null`).
- For each event: recompute `computeEntryHash(event, event.prevHash)` and check
  it equals the stored `entry_hash`; and check `event.prevHash` equals the
  previous event's stored `entry_hash` (linkage).
- Return `{ valid: boolean, length: number, brokenAt: string | null }` where
  `brokenAt` is the `id` of the first event that fails either check (`null` when
  valid). An empty ledger is `{ valid: true, length: 0, brokenAt: null }`.

New route: `GET /api/provenance/:projectId/verify` → 200 with the verify result.

---

## Verification Surface

Both, per approved design:

- **API:** `GET /api/provenance/:projectId/verify`.
- **UI:** `ProvenanceLedger.jsx` calls a new `apiClient.verifyProvenance(projectId)`
  and renders a badge:
  - valid → "✓ Ledger verified (N events)"
  - invalid → "✗ Tampering detected at event <id>"
  - The badge uses `role="status"` so its state is assertible in tests.

**Demo flow this enables:** open the Provenance Ledger (badge ✓) → edit one
event's `actor_type` directly in `storyforge.db` → re-open/refresh → badge shows
✗ at that event. Proves the property live rather than asserting it.

---

## Migration

New columns are added to `schema.sql`, which runs on fresh databases. Tests use
`:memory:` (always fresh). The dev `*.db` is gitignored and disposable; the spec
and README note: delete your local `storyforge.db` to pick up the new columns.
No migration framework is introduced (YAGNI for this slice). `CREATE TABLE IF
NOT EXISTS` will not alter an existing table's columns — this is acceptable
because there is no production data and the dev DB is throwaway.

---

## Units and Boundaries

| Unit | Responsibility | Depends on |
|---|---|---|
| `server/services/hashChain.js` | Pure `canonicalize` + `computeEntryHash` | `node:crypto` only |
| `server/services/provenanceService.js` | `addEvent` (now chains), `getEvents` (adds hashes), `verifyChain` (new) | `hashChain`, db |
| `server/routes/provenance.js` | Adds `GET /:projectId/verify` | provenanceService |
| `server/db/schema.sql` | Two new columns | — |
| `client/src/lib/apiClient.js` | `verifyProvenance(projectId)` | fetch |
| `client/src/pages/ProvenanceLedger.jsx` | Integrity badge | apiClient |

`hashChain.js` is deliberately isolated: it has no knowledge of Express, SQLite,
or React, so its determinism can be proven by unit tests alone.

---

## Testing (TDD throughout)

**hashChain (pure):**
- `canonicalize` is deterministic regardless of `metadata` key insertion order.
- `computeEntryHash` changes when any hashed field changes; is stable otherwise.

**provenanceService:**
- First event in a project has `prevHash === null`; second event's `prevHash`
  equals the first event's `entryHash` (linkage).
- `verifyChain` returns `valid: true` for an untampered chain, `length` correct.
- `verifyChain` detects a **mutated** event: change a stored row's `actor_type`
  via raw SQL, then `verifyChain` returns `valid: false` with `brokenAt` = that
  event's id.
- `verifyChain` detects a **deleted** event: delete a middle row via raw SQL,
  `verifyChain` reports the break (linkage failure at the following event).
- Empty project → `{ valid: true, length: 0, brokenAt: null }`.

**provenance route:**
- `GET /:projectId/verify` returns 200 and the verify result for a real chain.
- Reflects tampering (integration: add events, mutate a row, verify → invalid).

**client:**
- ProvenanceLedger renders the ✓ badge when `verifyProvenance` resolves valid.
- Renders the ✗ badge (with the broken event id) when it resolves invalid.

**Regression:** the existing cross-route integration test and all current
provenance/brief tests must remain green (additive fields only).

---

## Success Criteria

- Tampering with any stored provenance row is detectable via the verify
  endpoint and surfaced in the UI badge, pinpointing the first broken event.
- No existing test regresses; new behavior is TDD-covered including the
  raw-SQL-mutation detection tests.
- The honest caveat about tamper-evidence vs. tamper-proofing is present in code
  comments and any UI/API copy; nothing overclaims.
