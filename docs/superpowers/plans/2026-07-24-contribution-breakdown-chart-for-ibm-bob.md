# Task for IBM Bob: Real Per-Event Contribution Breakdown Chart on Home

## Context

`Home.jsx` currently shows one aggregate number: "X% Human Contribution."
That's accurate but flat — it doesn't show *how* that number was built.
This task adds a visual breakdown of the actual events that produced it: a
horizontal stacked bar where each real event is a segment sized by its
real content-weight, colored by who made it (human vs AI). This is real
data already being fetched — `Home.jsx` already has the full `events` array
via `useProvenanceStore()` (currently only used to compute the aggregate
percentage server-side; the array itself isn't rendered on this page at
all today).

**This is additive, not a replacement.** The existing two-card grid
(Human Contribution stat + AI Contribution stat) stays exactly as it is —
this adds a new section below it.

## Files You'll Touch

- Modify: `client/src/pages/Home.jsx`
- Modify: `client/src/pages/Home.test.jsx`
- Do NOT touch: `client/src/pages/ProvenanceLedger.jsx`,
  `client/src/pages/VerifyCertificate.jsx`,
  `client/src/pages/BriefBuilder.jsx`, any server file, any file under
  `client/src/lib/` or `client/src/store/`. Do not add any new npm
  dependency — this is plain Tailwind/flexbox, no charting library needed
  for a single stacked bar.

## Do Not Break

- `data-testid="home-pct"` and its exact existing content
  (`{humanContributionPct}% Human Contribution`) must be unchanged.
- All four existing `Home.test.jsx` tests set `events: []` in their store
  state and must keep passing unmodified — meaning your new breakdown
  section must render gracefully (nothing, or an empty-state message) when
  `events.length === 0`, not crash or show garbage.
- The existing "AI Contribution" card (the `100 - humanContributionPct}%`
  card) stays exactly as-is.

## Step 1: Compute each event's real weight, matching the server exactly

The server's actual weighting logic (`server/services/provenanceService.js`)
uses `metadata.contentLength` when it's a valid finite number ≥ 0, else
defaults to `1`. Match this exactly on the client so the breakdown's
proportions are honest and consistent with the aggregate percentage
already shown — don't invent a different weighting scheme:

```jsx
function eventWeight(event) {
  const len = event.metadata?.contentLength;
  return typeof len === 'number' && Number.isFinite(len) && len >= 0 ? len : 1;
}
```

## Step 2: Build the breakdown section in `Home.jsx`

Below the existing two-card grid, add (only when `events.length > 0`):

```jsx
{events.length > 0 && (
  <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl shadow-black/30" data-testid="contribution-breakdown">
    <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-4">Contribution breakdown</p>

    <div className="flex w-full h-4 rounded-full overflow-hidden bg-gray-800">
      {events.map((e) => {
        const weight = eventWeight(e);
        const pct = (weight / totalWeight) * 100;
        return (
          <div
            key={e.id}
            data-testid="contribution-segment"
            title={`${e.actorType} — ${e.action} (${e.component ?? 'n/a'})`}
            className={e.actorType === 'human' ? 'bg-indigo-500' : 'bg-gray-500'}
            style={{ width: `${pct}%` }}
          />
        );
      })}
    </div>

    <div className="flex items-center gap-5 mt-4">
      <span className="flex items-center gap-2 text-xs text-gray-400">
        <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Human
      </span>
      <span className="flex items-center gap-2 text-xs text-gray-400">
        <span className="w-2.5 h-2.5 rounded-full bg-gray-500" /> AI
      </span>
    </div>
    <p className="text-xs text-gray-600 mt-3">
      Each segment is one real event, sized by the same content-weighted
      metric behind the percentage above. Hover a segment for details.
    </p>
  </div>
)}
```

(`totalWeight` = `events.reduce((sum, e) => sum + eventWeight(e), 0)`,
computed once before the render, guarding against a zero total the same
way the section itself is already gated on `events.length > 0`.)

This uses indigo for human and a muted gray for AI — matching this same
page's own existing convention (the "Human Contribution" stat is already
indigo, "AI Contribution" is already the muted gray tone). Don't try to
reconcile this with `ProvenanceLedger.jsx`, which happens to use the
inverse color mapping for actor-type labels — that's a separate page and
out of scope for this task.

## Step 3: Test it

In `Home.test.jsx`, add a new test with realistic populated events (set via
`useProvenanceStore.setState(...)`, matching the pattern already used by
the existing tests):

```jsx
it('renders a contribution breakdown when events exist', async () => {
  useProvenanceStore.setState({
    events: [
      { id: 'e1', actorType: 'human', action: 'draft', component: 'treatment', metadata: { contentLength: 300 } },
      { id: 'e2', actorType: 'ai', action: 'generate', component: 'brief', metadata: { contentLength: 700 } },
    ],
    humanContributionPct: 30,
  });
  getProvenance.mockResolvedValue({ events: [], humanContributionPct: 30 }); // effect overwrites on mount; store's initial state above covers the synchronous first render

  render(<Home />);

  expect(screen.getByTestId('contribution-breakdown')).toBeInTheDocument();
  expect(screen.getAllByTestId('contribution-segment')).toHaveLength(2);
});
```

(Check how `getProvenance`'s resolved value interacts with the store's
initial `setState` in this file's existing tests — follow whichever
pattern the existing tests already use for asserting on pre-effect vs
post-effect state, don't introduce a new one.)

Also add a test confirming the section does NOT render when `events` is
empty (the existing four tests already exercise this implicitly since none
of them query `contribution-breakdown`, but add one explicit assertion
`expect(screen.queryByTestId('contribution-breakdown')).not.toBeInTheDocument()`
for a test with empty events, to make the empty-state contract explicit
rather than merely incidental).

## Step 4: Verify

Run `npx vitest run --root client`. Then start both dev servers, seed a
project with at least 2-3 real events of mixed actor type (via the actual
UI or `curl`, same pattern used throughout this project's manual
verification), and confirm in a real browser that the bar renders with
correctly proportioned segments and the hover tooltip shows real event
details. Describe this in your final report.

Run `npm test` from the repo root — must stay green, server suite
completely unaffected.

## Definition of Done

- Breakdown section renders only when real events exist, computed with the
  exact same weighting formula the server uses.
- All four existing `Home.test.jsx` tests still pass unmodified.
- New tests cover both the populated and empty-events cases.
- `npx vitest run --root client` and `npm test` from the repo root both
  fully green.
- Your report includes a real browser check with actual mixed-actor-type
  data, not just passing tests.

## Commit

```
git add client/src/pages/Home.jsx client/src/pages/Home.test.jsx
git commit -m "feat(client): real per-event contribution breakdown chart on Home

Home previously showed one flat aggregate percentage with no visibility
into which events produced it. Adds a stacked-bar breakdown where each
segment is one real event, sized by the exact same content-weighted metric
the server already computes the aggregate from -- not decorative, built
entirely from real ledger data already being fetched on this page.

Built with IBM Bob."
```
