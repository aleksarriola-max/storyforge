# Weighted (Real) Contribution Metric — Design

**Date:** 2026-07-04
**Status:** Approved (design), pending implementation plan
**Component:** Server provenance layer (metric computation + write endpoints)
**Builds on:** 2026-07-01 hash-chained ledger, 2026-07-02 signed export, 2026-07-03 authenticated writes

---

## Problem

StoryForge's flagship number — "% human contribution" — is currently a naive
event count: `humanEvents / totalEvents`. The product's own stated definition
(RESEARCH_ANALYSIS.md / ARCHITECTURE.md) is edit-intensity: contribution
weighted by how much content each event actually changed. A single one-line AI
tweak and a full human rewrite currently count identically. This cycle closes
that gap for the write paths that exist today, without inventing a revision UI
the product doesn't have yet.

## Goals (this cycle)

1. Provenance events can optionally carry a real, server-computed content
   weight (`contentLength`, a character count) instead of always counting as
   one flat unit.
2. `humanContributionPct` becomes a weighted average: events that report a
   content weight are weighted by it; events that don't default to weight `1`
   (today's behavior), so a ledger where nobody uses the new field behaves
   identically to today.
3. The one event the app currently auto-generates — the AI brief-generation
   event — gets a real, non-trivial weight computed from the actual generated
   content, so the metric is honest for the one flow that exists end-to-end
   today.
4. The generic human-event write endpoint can optionally report a weight the
   same way, so a future caller (e.g. a revision UI, or a script) can
   participate in the same weighting scheme without an API change.

## Non-Goals (explicitly deferred)

- **No revision/edit UI.** BriefBuilder does not gain a "revise" flow in this
  cycle. That is a materially larger feature (versioning, diff storage, a new
  page) and is a natural future cycle, not this one.
- **No stored content or diff history.** The server computes a *length* from
  submitted content and discards the text. There is no audit trail of what the
  content actually was or how it changed — only a magnitude number.
- **No change to the hash chain, signing, or auth.** The weight lives inside
  the existing `metadata` JSON field, which is already part of what gets
  canonicalized, hash-chained, and signed — no schema or crypto changes.

## Trust Model (the crux decision)

Cycle 3 established that a client must never be trusted to self-assert a
claim that determines the contribution metric (there, actor identity; here,
edit magnitude). Consistent with that: the write endpoints accept an optional
**`content: string`**, and the **server computes `content.length`** itself.
Nothing in this feature accepts a client-supplied numeric weight directly. A
client can still choose to report a small `content` string to under-report its
own weight, or omit `content` to fall back to the default weight of `1` — but
it cannot fabricate an inflated number the server didn't derive from actual
submitted text.

## Honest Caveat (code comments + spec)

This is a magnitude signal, not a diff. `contentLength` measures how much text
was submitted in a single write, not what specifically changed relative to a
prior version (there is no prior-version tracking in this cycle). Two edits of
equal length are weighted equally regardless of what changed. A future
revision-workspace cycle that tracks before/after content could layer real
diffing on top of this same `metadata.contentLength` mechanism.

---

## Weight Formula

```
weight(event) =
  event.metadata.contentLength   if it is a finite number >= 0
  1                              otherwise (the pre-existing implicit weight)

humanContributionPct(events) =
  0                                                     if events is empty
                                                          or sum(weight) === 0
  round(100 * sum(weight of human events) / sum(weight of all events))
                                                          otherwise
```

This is a change to `provenanceService.humanContributionPct`'s internals only
— its signature, `computeHumanContributionPct`'s signature, and every caller
(both provenance routes, the client) are unchanged. No schema migration: the
weight lives in the existing `metadata` TEXT column.

## Where It Plugs In

**`POST /brief/generate`** (server already holds the real generated brief
object — no trust question here, this is server-generated content): the route
computes `contentLength` from the brief before logging its `ai` event:

```
const { _meta, ...briefContent } = brief;
const contentLength = JSON.stringify(briefContent).length;
```

and adds `contentLength` to the event's existing `metadata` object (alongside
`model`, `temperature`, `tokens`).

**`POST /provenance/:projectId`** (the generic authenticated human-event
endpoint): accepts an optional `content: string` in the body. The server always
strips any `contentLength` key the caller put directly in `metadata` — that
key is never accepted as-is from a client, full stop. It is then set from the
server's own computation, and only from that: if `content` is present and a
string, `metadata.contentLength = content.length`; otherwise `metadata` has no
`contentLength` at all, and the event falls back to the default weight of `1`.
This closes the loophole a naive "overwrite if present" rule would leave open
(a client omitting `content` but still hand-setting `metadata.contentLength`
directly) and keeps the same discipline cycle 3 established: a client can omit
participating in the weighting scheme, but it cannot fabricate a weight the
server did not itself derive from real submitted text. If `content` is present
but not a string, that is a 400 (malformed request), consistent with the
endpoint's existing validation style. All other caller-supplied `metadata` keys
pass through unchanged.

---

## Data Flow

**AI generation:** brief route generates the brief, computes `contentLength`
from it, logs an `ai` event whose `metadata` includes `contentLength`. The
ledger and certificate carry this exactly as they carry `model`/`tokens` today
— no new code path in `provenanceService.addEvent`, `verifyChain`,
`buildCertificate`, or `verifyCertificate`; `metadata` is opaque to all of
them.

**Human write:** an authenticated caller optionally includes `content` in the
POST body. The route derives `contentLength` server-side and merges it into
`metadata` before calling `addEvent`. A caller that never sends `content`
(e.g. every existing test, and any future caller that doesn't care about
weighting) is unaffected.

**Reading the metric:** `humanContributionPct(events)` (used by both the GET
route and `computeHumanContributionPct`) sums weights instead of counting
events. No API surface changes; only the arithmetic inside is corrected.

## Error Handling

- `content` present in a `POST /provenance/:id` body but not a string → 400
  (matches the existing `action`-required validation pattern).
- A stored/read `metadata.contentLength` that is not a finite number ≥ 0 (e.g.
  corrupted data, or a value from before this feature existed) is treated as
  absent → weight `1`. This must never throw; a malformed weight degrades to
  the safe default, not a crash.
- `sum(weight) === 0` (every event in the project explicitly reported
  `contentLength: 0`) → `humanContributionPct` returns `0`, not `NaN`.

---

## Testing (TDD throughout)

**provenanceService (`humanContributionPct`):**
- All-unweighted events (no `metadata.contentLength` anywhere) → same result
  as today's naive count (regression guard — proves the default preserves
  existing behavior exactly).
- A human event with a large `contentLength` and an AI event with a small one
  → human percentage dominates, proving weighting (not counting) drives the
  result.
- An event with an invalid `contentLength` (negative, string, `NaN`) → treated
  as weight `1`, not thrown.
- All events reporting `contentLength: 0` → returns `0`, not `NaN`.
- Empty project → `0` (existing behavior, unchanged).

**brief route:**
- The logged `ai` event's `metadata.contentLength` is a positive number
  reflecting the actual generated brief's size (assert `typeof number` and
  `> 0`; exact value is a deterministic function of the mocked generator's
  output, so a golden-value assertion is also acceptable if convenient).

**provenance route:**
- `POST /:projectId` with a `content` string in the body → the stored event's
  `metadata.contentLength` equals `content.length`.
- `POST /:projectId` with no `content` → the stored event has no
  `contentLength` in `metadata` (or it is absent/undefined) and contributes
  weight `1` to a subsequent `humanContributionPct` computation.
- `POST /:projectId` with a non-string `content` → 400.

**Regression:** the existing cross-route integration test that mixes one
unweighted human event with one (now-weighted) AI event must be updated: give
the human event a comparable `content` string so the test demonstrates a
meaningful weighted percentage, rather than asserting a percentage that only
made sense under naive counting. All other existing tests (which use
all-unweighted events) require no changes, per the default-preserves-behavior
guarantee above.

---

## Success Criteria

- `humanContributionPct` computes a weighted average, not an event count, and
  is provably backward-compatible for any ledger that never uses the new
  field.
- The AI brief-generation event — the one event the app currently
  auto-generates — carries a real, server-computed content weight.
- No client can inflate its own weight without submitting real content whose
  length the server itself measures.
- No schema, hash-chain, signing, or auth change; no existing test regresses
  except the one integration test whose fix is the explicit point of this
  cycle.
