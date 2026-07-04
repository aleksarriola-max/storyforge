# Weighted Contribution Metric Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make StoryForge's "% human contribution" a weighted average by content size instead of a naive event count, without any new UI, schema, or crypto changes.

**Architecture:** `provenanceService.humanContributionPct` reads an optional `metadata.contentLength` per event as its weight (default `1`, preserving today's behavior exactly when unused). The brief route computes a real weight from the AI-generated content it already holds server-side. The generic human-write route accepts an optional `content` string and derives its weight the same way — always stripping any client-supplied `contentLength` first, so a client can never self-assert a weight.

**Tech Stack:** Node.js (ESM) + Express + `node:sqlite` + Vitest/Supertest. No new runtime dependency, no schema migration (the weight lives in the existing `metadata` TEXT column).

## Global Constraints

- Weight formula: `weight(event) = event.metadata.contentLength` if it is a finite number `>= 0`, else `1`. `humanContributionPct(events) = 0` if `events.length === 0` or the summed weight is `0`; otherwise `round(100 * humanWeight / totalWeight)`.
- The weight lives in the existing `metadata` JSON field — no schema, hash-chain, signing, or auth changes anywhere in this plan.
- Trust rule (the crux): a client is NEVER allowed to set `metadata.contentLength` directly. The provenance write route always strips that key from any caller-supplied `metadata` first, then sets it ONLY from `content.length` if a `content` string was submitted. If no `content` is submitted, the event has no `contentLength` at all (falls back to weight `1`) — even if the caller tried to hand-set one.
- `content` in the provenance-write request body is optional; if present it must be a string, else 400.
- Backward compatibility is provable: any ledger where no event ever carries `metadata.contentLength` computes an identical percentage to today's naive count. This must hold for every pre-existing test that doesn't opt into the new field.
- All work is TDD: failing test first, watch it fail, minimal implementation, watch it pass, commit. Run the focused test while iterating; run the full server suite (`npx vitest run --root server`) once before each commit.

---

### Task 1: Weighted `humanContributionPct` in provenanceService

**Files:**
- Modify: `server/services/provenanceService.js`
- Test: `server/test/provenanceService.test.js`

**Interfaces:**
- Produces: `humanContributionPct(events)` and `computeHumanContributionPct(projectId)` keep their exact existing signatures and return types (`number`, 0-100). Only their internal arithmetic changes — every existing caller (both provenance routes, all other tests) needs no changes.

- [ ] **Step 1: Write the failing tests**

Add these three cases to `server/test/provenanceService.test.js`, immediately after the existing `it('humanContributionPct returns 0 for an empty array', ...)` case (do not remove or modify any existing test — they are the regression guard proving the default weight of `1` preserves today's behavior):

```js
  it('humanContributionPct weights events by metadata.contentLength when present', () => {
    const pct = service.humanContributionPct([
      { actorType: 'human', metadata: { contentLength: 10 } },
      { actorType: 'ai', metadata: { contentLength: 90 } },
    ]);
    expect(pct).toBe(10);
  });

  it('humanContributionPct falls back to weight 1 for an invalid contentLength', () => {
    const pct = service.humanContributionPct([
      { actorType: 'human', metadata: { contentLength: -5 } }, // invalid: negative
      { actorType: 'ai', metadata: { contentLength: 'lots' } }, // invalid: not a number
    ]);
    // Both invalid → both fall back to weight 1 → 50/50
    expect(pct).toBe(50);
  });

  it('humanContributionPct returns 0 (not NaN) when every event reports contentLength 0', () => {
    const pct = service.humanContributionPct([
      { actorType: 'human', metadata: { contentLength: 0 } },
      { actorType: 'ai', metadata: { contentLength: 0 } },
    ]);
    expect(pct).toBe(0);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/provenanceService.test.js --root server`
Expected: FAIL — the first new test expects `10` but the current naive-count implementation returns `50` (1 human of 2 events); the other two new cases likewise don't match naive counting.

- [ ] **Step 3: Write minimal implementation**

In `server/services/provenanceService.js`, replace the existing `humanContributionPct` function:

```js
  function humanContributionPct(events) {
    if (events.length === 0) return 0;
    const humanCount = events.filter((e) => e.actorType === 'human').length;
    return Math.round((humanCount / events.length) * 100);
  }
```

with:

```js
  // Weight of an event for contribution purposes. metadata.contentLength (a
  // server-computed character count — see the brief and provenance routes) is
  // used when present and valid; otherwise the event counts as one flat unit,
  // exactly matching this function's pre-existing (unweighted) behavior.
  function weightOf(event) {
    const w = event.metadata && event.metadata.contentLength;
    return typeof w === 'number' && Number.isFinite(w) && w >= 0 ? w : 1;
  }

  function humanContributionPct(events) {
    if (events.length === 0) return 0;
    let humanWeight = 0;
    let totalWeight = 0;
    for (const event of events) {
      const w = weightOf(event);
      totalWeight += w;
      if (event.actorType === 'human') humanWeight += w;
    }
    if (totalWeight === 0) return 0;
    return Math.round((humanWeight / totalWeight) * 100);
  }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run test/provenanceService.test.js --root server`
Expected: PASS — all existing cases (including `computeHumanContributionPct computes the percentage of human events` and `humanContributionPct computes the percentage from a given events array`, both of which use no `metadata.contentLength` and therefore prove the default-weight-1 backward-compatibility) plus the 3 new cases.

- [ ] **Step 5: Commit**

```bash
git add server/services/provenanceService.js server/test/provenanceService.test.js
git commit -m "feat(server): weight humanContributionPct by metadata.contentLength"
```

---

### Task 2: Real content weight on AI brief-generation events

**Files:**
- Modify: `server/routes/brief.js`
- Test: `server/test/brief.route.test.js`

**Interfaces:**
- Consumes: `weightOf`/`humanContributionPct` (Task 1) — no direct call here, but this task is what gives the AI event a non-default weight for that formula to act on.
- Produces: no new exports. The `ai` provenance event logged by `POST /brief/generate` now includes `metadata.contentLength`, a positive number.

- [ ] **Step 1: Write the failing test**

In `server/test/brief.route.test.js`, add these two assertions to the end of the existing `it('generates a brief and logs an ai provenance event', ...)` test (inside `describe('POST /api/brief/generate', ...)`), right after the existing `expect(res.body.event.component).toBe('brief');` line:

```js
    expect(res.body.event.metadata.contentLength).toBeTypeOf('number');
    expect(res.body.event.metadata.contentLength).toBeGreaterThan(0);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/brief.route.test.js --root server`
Expected: FAIL — `res.body.event.metadata.contentLength` is `undefined`, not a number.

- [ ] **Step 3: Write minimal implementation**

In `server/routes/brief.js`, replace the success-path `try` block:

```js
    // The generation already happened; a provenance-write failure is an
    // internal server fault (500), distinct from the upstream failure above.
    try {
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
      res.status(500).json({ error: `Failed to log provenance: ${err.message}` });
    }
```

with:

```js
    // The generation already happened; a provenance-write failure is an
    // internal server fault (500), distinct from the upstream failure above.
    try {
      // Real weight for the contribution metric: the size of the content this
      // generation actually produced (excluding the _meta envelope), not a
      // flat per-event count.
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
      res.status(500).json({ error: `Failed to log provenance: ${err.message}` });
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/brief.route.test.js --root server`
Expected: PASS — all cases in the file, including the two new assertions. The `brief router error mapping` describe block's mocked `provenanceService.addEvent` (`() => ({ id: 'e1' })`) is untouched by this change and keeps passing, since it doesn't inspect the `metadata` argument.

- [ ] **Step 5: Commit**

```bash
git add server/routes/brief.js server/test/brief.route.test.js
git commit -m "feat(server): compute a real content weight for ai brief-generation events"
```

---

### Task 3: Provenance write route accepts `content`, closes the self-asserted-weight loophole

**Files:**
- Modify: `server/routes/provenance.js`
- Test: `server/test/provenance.route.test.js`

**Interfaces:**
- Consumes: nothing new from earlier tasks directly (Task 1's formula is what makes this task's `contentLength` matter downstream).
- Produces: `POST /:projectId` accepts an optional `content: string` in the body. On success, the stored event's `metadata.contentLength` is `content.length` when `content` was given, and is absent otherwise — regardless of anything the caller put directly in `metadata.contentLength`. Non-string `content` → 400.

- [ ] **Step 1: Write the failing tests**

Add these four cases to `server/test/provenance.route.test.js`, immediately after the existing `it('POST records the authenticated user as a human actor, ignoring body-claimed identity', ...)` case (using the file's existing `postEvent(app, projectId, body)` helper):

```js
  it('POST with content computes and stores contentLength from its length', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit', content: 'hello world' });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.body.events[0].metadata.contentLength).toBe('hello world'.length);
  });

  it('POST rejects a non-string content with 400', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await postEvent(app, 'p1', { action: 'edit', content: 12345 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/content/i);
  });

  it('POST ignores a client-supplied metadata.contentLength when no content is given', async () => {
    const app = createApp({ db: createDb(':memory:') });
    // A forged weight with no real content behind it must not be stored.
    await postEvent(app, 'p1', { action: 'edit', metadata: { contentLength: 999999 } });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.body.events[0].metadata.contentLength).toBeUndefined();
  });

  it('POST recomputes contentLength from content even if metadata already claims a different value', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', {
      action: 'edit',
      content: 'short',
      metadata: { contentLength: 999999 },
    });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.body.events[0].metadata.contentLength).toBe('short'.length);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/provenance.route.test.js --root server`
Expected: FAIL — the route currently passes `metadata` straight through unmodified and never reads `content`, so none of the four new cases match (the first expects a computed length that isn't computed; the third and fourth expect the forged `999999` to be stripped, but it currently passes through as-is).

- [ ] **Step 3: Write minimal implementation**

In `server/routes/provenance.js`, replace the `POST /:projectId` handler:

```js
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
```

with:

```js
  router.post('/:projectId', requireAuth, (req, res) => {
    const { action, component, metadata, content } = req.body || {};
    if (!action) {
      return res.status(400).json({ error: 'action is required' });
    }
    if (content !== undefined && typeof content !== 'string') {
      return res.status(400).json({ error: 'content must be a string' });
    }
    // Never trust a client-supplied contentLength — strip it unconditionally,
    // then re-derive it only from real submitted content. A caller that omits
    // `content` gets no contentLength at all (weight defaults to 1); it
    // cannot fabricate a larger weight by hand-setting metadata.contentLength.
    const rawMetadata = metadata && typeof metadata === 'object' ? metadata : {};
    const { contentLength: _ignored, ...safeMetadata } = rawMetadata;
    const finalMetadata =
      content !== undefined ? { ...safeMetadata, contentLength: content.length } : safeMetadata;
    const event = provenanceService.addEvent({
      projectId: req.params.projectId,
      actorType: 'human',
      actorId: req.user.id,
      action,
      component,
      metadata: finalMetadata,
    });
    res.status(201).json({ event });
  });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run test/provenance.route.test.js --root server`
Expected: PASS — all existing cases in the file plus the 4 new ones. In particular, the pre-existing `POST records the authenticated user as a human actor, ignoring body-claimed identity` test (which posts `actorType`/`actorId` in the body with no `content`/`metadata.contentLength`) is unaffected: `metadata` there is `undefined`, so `rawMetadata` is `{}`, `safeMetadata` is `{}`, and since `content` is `undefined` too, `finalMetadata` is `{}` — identical to today's behavior.

- [ ] **Step 5: Commit**

```bash
git add server/routes/provenance.js server/test/provenance.route.test.js
git commit -m "feat(server): accept optional content on provenance writes, server-derived weight only"
```

---

### Task 4: Fix the one test whose expected percentage changes, final verification

**Files:**
- Modify: `server/test/integration.test.js`

**Interfaces:**
- Consumes: the weighted formula (Task 1), the AI event's real weight (Task 2), and the provenance route's `content` support (Task 3) — this task ties all three together in the one place where the metric's old naive-count answer is no longer correct.

- [ ] **Step 1: Update the affected test**

In `server/test/integration.test.js`, replace the entire `it('reflects a mixed human/ai ledger in the human-contribution percentage', ...)` test:

```js
  it('reflects a mixed human/ai ledger in the human-contribution percentage', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const projectId = 'proj-mixed';

    await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId, roughIdea: 'idea' });
    await request(app)
      .post(`/api/provenance/${projectId}`)
      .set('Authorization', BEARER)
      .send({ action: 'edit', component: 'brief' });

    const prov = await request(app).get(`/api/provenance/${projectId}`);
    expect(prov.body.events).toHaveLength(2);
    expect(prov.body.humanContributionPct).toBe(50); // 1 human of 2
  });
```

with:

```js
  it('reflects a mixed human/ai ledger in the human-contribution percentage, weighted by content size', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const projectId = 'proj-mixed';

    const gen = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId, roughIdea: 'idea' });
    const aiContentLength = gen.body.event.metadata.contentLength;
    expect(aiContentLength).toBeGreaterThan(0);

    // Give the human event a content string of the SAME length as the AI
    // event's, so the two carry equal weight and the expected result is
    // exactly 50% — independent of the mocked brief's exact size.
    await request(app)
      .post(`/api/provenance/${projectId}`)
      .set('Authorization', BEARER)
      .send({ action: 'edit', component: 'brief', content: 'x'.repeat(aiContentLength) });

    const prov = await request(app).get(`/api/provenance/${projectId}`);
    expect(prov.body.events).toHaveLength(2);
    expect(prov.body.humanContributionPct).toBe(50); // equal weight → 50%
  });
```

(The other test in this file, `persists the ai generation event so the provenance route can read it back`, has only the one `ai` event and no human events — its `expect(prov.body.humanContributionPct).toBe(0)` holds true under any weighting, since human weight is always `0` when there are no human events. It needs no change.)

- [ ] **Step 2: Run the file to verify it passes**

Run: `npx vitest run test/integration.test.js --root server`
Expected: PASS — both tests in the file.

- [ ] **Step 3: Run the full server suite**

Run: `npx vitest run --root server`
Expected: PASS — every test file green, with no other test requiring changes (every other write in the suite either uses a single actor type, or never supplies `content`/`metadata.contentLength` and so keeps its pre-existing naive-count-equivalent result under the default weight of `1`).

- [ ] **Step 4: Commit**

```bash
git add server/test/integration.test.js
git commit -m "test(server): update cross-route ledger test for the weighted contribution metric"
```

---

## Final Verification

- [ ] Run the full monorepo suite: `npm test`. Expected: all server and client tests green (no client changes in this plan; the client already just displays whatever `humanContributionPct` the server returns).
- [ ] Manual smoke (optional): generate a brief via the client, then `curl -XPOST` a human provenance event with a short `content` string and one with a long one; confirm via `GET /api/provenance/:id` that the longer `content` produces a larger stored `metadata.contentLength`, and that `humanContributionPct` shifts accordingly rather than treating both events as equal.

## Notes for the Implementer

- **No schema, hash-chain, signing, or auth changes anywhere in this plan.** If you find yourself touching `schema.sql`, `hashChain.js`, `signingService.js`, or `authService.js`, stop — that's out of scope.
- **The trust rule is absolute, not conditional on `content` being present or valid.** Always strip `metadata.contentLength` from the incoming body first; only ever re-add it from `content.length`.
- Keep the honest framing: `contentLength` is a magnitude signal from a single write, not a diff against a prior version — there is no prior-version tracking in this cycle.
