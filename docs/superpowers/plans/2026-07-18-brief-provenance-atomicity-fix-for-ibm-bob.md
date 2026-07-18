# Task for IBM Bob: Stop Discarding a Successfully Generated Brief When Its Provenance Write Fails

## Context

StoryForge is a Node.js/Express + React app (npm workspaces: `server/`,
`client/`). `POST /api/brief/generate` (`server/routes/brief.js`) does two
things in sequence: (1) calls IBM watsonx.ai Granite to generate a creative
brief, then (2) logs an `ai` provenance event recording that generation.

This was flagged during an earlier gap analysis of this codebase (finding
#4, "brief generation and its provenance write aren't atomic") and
deliberately left as low priority at the time, because `watsonxService` was
mocked — generation was free and instant, so losing a result on a rare
in-process failure cost nothing.

That's no longer true. `server/services/watsonxService.js` now makes a real
call to IBM watsonx.ai Granite when credentials are configured (IAM token
exchange + a real chat-completion request) — a real network round-trip that
costs real API usage. The current code:

```js
let brief;
try {
  brief = await watsonxService.generateBrief(roughIdea, { medium, client });
} catch (err) {
  return res.status(502).json({ error: `Brief generation failed: ${err.message}` });
}

try {
  const { _meta, ...briefContent } = brief;
  const contentLength = JSON.stringify(briefContent).length;
  const event = provenanceService.addEvent({
    projectId,
    actorType: 'ai',
    actorId: brief._meta.model,
    action: 'generate',
    component: 'brief',
    metadata: { model: brief._meta.model, temperature: brief._meta.temperature, tokens: brief._meta.tokens, contentLength },
  });
  res.status(200).json({ brief, event });
} catch (err) {
  res.status(500).json({ error: `Failed to log provenance: ${err.message}` });
}
```

If `generateBrief` succeeds — the real Granite call already happened, the
user is already paying for it — but the follow-up `provenanceService.addEvent`
throws (a locked SQLite file, a transient disk error, whatever), the route
discards the brief entirely and returns a bare `500`. The user has to
re-click "Generate" and burn a second real API call to get content they
already paid for once. That's the bug this brief fixes.

**This is a narrowly scoped fix — one route, one failure path.** Do not
touch `provenanceService.addEvent`'s internals, the `/api/provenance/*`
routes (their write path has no equivalent problem — there's no expensive
upstream call to protect there), or the client's response handling unless
Step 4 below tells you to.

## Files You'll Touch

- Modify: `server/routes/brief.js`
- Modify: `server/test/brief.route.test.js`
- Do NOT touch: `server/services/provenanceService.js`, `server/services/watsonxService.js`,
  `server/routes/provenance.js`, any file under `client/` (see Step 4 for why
  the client needs no change).

## Step 1: Write the failing test first

In `server/test/brief.route.test.js`, there's an existing test in the
`'brief router error mapping'` describe block:

```js
it('returns 500 when provenance logging fails after a successful generation', async () => {
  const app = makeApp({
    provenanceService: { addEvent: () => { throw new Error('database is locked'); } },
  });
  const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1', roughIdea: 'a real idea' });
  expect(res.status).toBe(500);
  expect(res.body.error).toMatch(/locked/);
});
```

Replace it with a test asserting the NEW, correct behavior — the brief is
still returned, with the provenance failure surfaced as a field rather than
discarding the response:

```js
it('still returns the brief when provenance logging fails after a successful generation', async () => {
  const app = makeApp({
    provenanceService: { addEvent: () => { throw new Error('database is locked'); } },
  });
  const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1', roughIdea: 'a real idea' });
  expect(res.status).toBe(200);
  expect(res.body.brief.title).toBe('t');
  expect(res.body.event).toBeNull();
  expect(res.body.provenanceError).toMatch(/locked/);
});
```

(`okBrief` in that test file has `title: 't'` — see the existing
`makeApp`/`okBrief` fixture above this block, unchanged.)

Run `npx vitest run --root server` and confirm this new test fails (it will
fail against the current code, which still returns 500 with no `brief` in
the body) — that's the RED step.

## Step 2: Fix the route

In `server/routes/brief.js`, change the second `try`/`catch` so a
provenance-write failure no longer discards the already-generated brief:

```js
try {
  const { _meta, ...briefContent } = brief;
  const contentLength = JSON.stringify(briefContent).length;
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
      contentLength,
    },
  });
  res.status(200).json({ brief, event });
} catch (err) {
  // Generation already happened — a real, paid-for watsonx.ai call in
  // production. Discarding the brief because this secondary bookkeeping
  // write failed would waste that cost and hand the user nothing for it.
  // Return the brief anyway; surface the provenance failure as a field so
  // the caller knows this generation's audit trail is incomplete, instead
  // of silently pretending it succeeded.
  res.status(200).json({ brief, event: null, provenanceError: `Failed to log provenance: ${err.message}` });
}
```

Nothing else in the route changes — the `502` path for a `generateBrief`
failure (before any cost was committed to a *logged* event) is unaffected
and stays exactly as it is; this fix only touches the branch where
generation already succeeded.

## Step 3: Verify

Run `npx vitest run --root server` again. The test from Step 1 should now
pass, and every other test in `brief.route.test.js` (the 401/400/404 tests,
the 502-on-generation-failure test, the happy-path test) should be
unaffected — they don't touch this branch. Then run `npm test` from the
repo root to confirm the full monorepo suite (server + client) is still
green.

## Step 4: Why the client needs no change (verify this, don't just take it on faith)

Open `client/src/pages/BriefBuilder.jsx` and confirm for yourself: its
`handleGenerate` function does `const { brief } = await generateBrief(...)`
— it destructures only `brief` from the response and never reads `event` or
checks for a `provenanceError` field. That means on the degraded path
(brief returned, provenance logging failed) the UI will keep working exactly
as it does today — the user sees their brief. It just won't see a warning
that the audit-trail write failed for that specific generation, since
nothing in the UI surfaces that field. That's an acceptable, honest gap for
this narrowly-scoped fix (the alternative — silently losing the brief — was
strictly worse), not something to silently "improve" by adding UI you
weren't asked to add. If you want to flag this as a follow-up idea in your
final report, that's fine — just don't implement UI changes as part of this
task.

## Definition of Done

- `server/routes/brief.js`: a provenance-write failure after a successful
  generation returns `200` with `{ brief, event: null, provenanceError }`,
  never a bare `500` that discards the brief.
- The `502` path (generation itself fails) is untouched and still returns
  `502` with no `brief` in the body — that failure mode is correct as-is
  and out of scope for this fix.
- `server/test/brief.route.test.js` updated per Step 1; `npx vitest run --root server`
  100% pass.
- `npm test` from the repo root — full monorepo suite green, same client
  test count as before (no client files touched).

## Commit

```
git add server/routes/brief.js server/test/brief.route.test.js
git commit -m "fix(server): don't discard a successfully generated brief on a provenance-write failure

POST /api/brief/generate previously returned a bare 500 if the provenance
log write failed after a successful watsonx.ai Granite call, discarding the
generated brief entirely. Now that Granite calls are real (not mocked), this
threw away a real, paid-for API result on every occurrence. The route now
returns the brief with event: null and a provenanceError field describing
the logging failure, instead of losing the content.

Closes gap analysis finding #4 ('brief generation and its provenance write
aren't atomic'), deliberately deferred earlier when generation was mocked
and free.

Built with IBM Bob."
```
