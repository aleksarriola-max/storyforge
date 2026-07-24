# Task for IBM Bob: Surface Real Data StoryForge Already Fetches But Discards

## Context

The four app pages (Home, Brief Builder, Provenance Ledger, Verify Certificate)
read as visually sparse — not because there's nothing to show, but because
each page throws away most of the real data it already fetches. This task
fixes that entirely with data already flowing through the app; it adds
**zero new server endpoints and zero new fetches for most items** — it's
almost entirely "render more of what's already in the response object."

Examples of what's currently discarded, confirmed by reading the actual
code:
- `generateBrief()`'s real response has `medium`, `tone`, `emotionalTarget`,
  `constraints`, `deliverables`, `originality_notes`, `risk_flags`, and a
  `_meta` object (`model`, `temperature`, `tokens`, `mocked`) — `BriefBuilder.jsx`
  only ever renders `.title` and `.audience`.
- Every provenance event has `timestamp`, `actorId`, and `metadata` —
  `ProvenanceLedger.jsx`'s event list only renders `actorType`/`action`/`component`.
- `ensureProject()`'s resolved value (`{ project: { id, title, createdAt } }`)
  is currently discarded entirely (`.catch(() => {})` with no `.then`) in
  `Home.jsx`.
- `VerifyCertificate.jsx` fully parses the uploaded certificate
  (`const certificate = JSON.parse(text)`) but only ever reads it to pass to
  the verifier — its own fields (`generatedAt`, `algorithm`, `chainHead`,
  `disclaimer`) are never shown.

**This is a companion task to a separate brief** (task brief file
`2026-07-24-log-human-event-for-ibm-bob.md`, if it's been handed to you
separately) which adds a new *write* path. This brief is display-only —
don't add any new POST/write behavior here.

## Files You'll Touch

- Create: `client/src/lib/format.js`
- Modify: `client/src/pages/BriefBuilder.jsx`
- Modify: `client/src/pages/ProvenanceLedger.jsx`
- Modify: `client/src/pages/Home.jsx`
- Modify: `client/src/pages/VerifyCertificate.jsx`
- Modify (as needed): `client/src/pages/BriefBuilder.test.jsx`,
  `client/src/pages/ProvenanceLedger.test.jsx`, `client/src/pages/Home.test.jsx`,
  `client/src/pages/VerifyCertificate.test.jsx` — only to add new tests for
  new behavior; do not weaken or remove any existing assertion.
- Do NOT touch: any server file, `client/src/App.jsx`, `client/src/pages/Landing.jsx`,
  `client/src/store/projectStore.js`, `client/src/store/provenanceStore.js`
  (no store changes needed — everything here is either local component state
  or already-passed-through data).

## Do Not Break — read before touching anything

- `BriefBuilder.test.jsx` mocks `generateBrief` resolving brief objects with
  **only** `{title, audience}` in two of its three tests. Every new field
  you render must be optional-guarded (`{brief.tone && ...}`,
  `{Array.isArray(brief.constraints) && brief.constraints.length > 0 && ...}`,
  etc.) — a crash on a partial fixture breaks existing passing tests.
  `data-testid="brief-output"` must remain the existing wrapper; `brief.title`
  must still render exactly once as before.
- `ProvenanceLedger.test.jsx`'s event fixtures are minimal
  (`{id, actorType, action, component}` — no `timestamp`/`metadata`/hashes).
  Guard every new field the same way. `data-testid="provenance-event"` must
  stay the single per-event container — `getAllByTestId('provenance-event')`
  asserts length === event count; do not add a second element with that
  testid per event.
- `role="status"` currently appears exactly **once** per page
  (`ProvenanceLedger.jsx`'s verification banner, `VerifyCertificate.jsx`'s
  result). Multiple existing tests do unscoped `screen.getByRole('status')`
  expecting exactly one match — **do not add any new `role="status"`
  element to either page.** Same for `role="alert"` — reuse the existing
  error block on each page rather than adding a second one.
- `VerifyCertificate.jsx`'s `role="status"` element's `className` must keep
  literally containing the substring `text-green-600` / `text-red-600`
  (`VerifyCertificate.test.jsx` checks `.className.toContain(...)` directly)
  — don't touch that div's className when adding the new summary block.
- `Home.test.jsx`'s `getByText('Meridian Brand Campaign')` and
  `data-testid="home-pct"` (exact format `"{pct}% Human Contribution"`) must
  be unaffected.

## Step 1: `client/src/lib/format.js`

A small shared helper, used by every other step below:

```js
export function formatTimestamp(iso) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return null;
  }
}
```

Write a test file `client/src/lib/format.test.js`: formats a real ISO string
into a non-empty string, returns `null` for `undefined`/`null`/an invalid
string input (don't throw).

## Step 2: `BriefBuilder.jsx` — render the rest of the Granite brief

Current output card:

```jsx
{activeProject.brief && (
  <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl shadow-black/30" data-testid="brief-output">
    <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-3">Generated brief</p>
    <h2 className="text-lg font-bold text-gray-100 mb-2">{activeProject.brief.title}</h2>
    <p className="text-sm text-gray-300 leading-relaxed">{activeProject.brief.audience}</p>
  </div>
)}
```

Extend it (keep `title`/`audience` exactly as-is, add everything below,
each field individually guarded):

```jsx
{activeProject.brief && (
  <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl shadow-black/30" data-testid="brief-output">
    <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-3">Generated brief</p>
    <h2 className="text-lg font-bold text-gray-100 mb-2">{activeProject.brief.title}</h2>
    <p className="text-sm text-gray-300 leading-relaxed mb-4">{activeProject.brief.audience}</p>

    <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
      {activeProject.brief.medium && (
        <div><span className="text-xs text-gray-500 uppercase tracking-wide block mb-1">Medium</span>{activeProject.brief.medium}</div>
      )}
      {activeProject.brief.tone && (
        <div><span className="text-xs text-gray-500 uppercase tracking-wide block mb-1">Tone</span>{activeProject.brief.tone}</div>
      )}
      {activeProject.brief.emotionalTarget && (
        <div className="col-span-2"><span className="text-xs text-gray-500 uppercase tracking-wide block mb-1">Emotional target</span>{activeProject.brief.emotionalTarget}</div>
      )}
    </div>

    {Array.isArray(activeProject.brief.deliverables) && activeProject.brief.deliverables.length > 0 && (
      <div className="mb-4">
        <span className="text-xs text-gray-500 uppercase tracking-wide block mb-2">Deliverables</span>
        <ul className="text-sm text-gray-300 space-y-1 list-disc list-inside">
          {activeProject.brief.deliverables.map((d, i) => <li key={i}>{d}</li>)}
        </ul>
      </div>
    )}

    {Array.isArray(activeProject.brief.constraints) && activeProject.brief.constraints.length > 0 && (
      <div className="mb-4">
        <span className="text-xs text-gray-500 uppercase tracking-wide block mb-2">Constraints</span>
        <ul className="text-sm text-gray-300 space-y-1 list-disc list-inside">
          {activeProject.brief.constraints.map((c, i) => <li key={i}>{c}</li>)}
        </ul>
      </div>
    )}

    {activeProject.brief.originality_notes && (
      <p className="text-sm text-gray-400 italic mb-4">{activeProject.brief.originality_notes}</p>
    )}

    {Array.isArray(activeProject.brief.risk_flags) && activeProject.brief.risk_flags.length > 0 && (
      <div className="mb-4 bg-amber-950/40 border border-amber-800 rounded-lg p-3" data-testid="brief-risk-flags">
        <span className="text-xs font-semibold text-amber-400 uppercase tracking-wide block mb-1">Risk flags</span>
        <ul className="text-sm text-amber-300 space-y-1 list-disc list-inside">
          {activeProject.brief.risk_flags.map((r, i) => <li key={i}>{r}</li>)}
        </ul>
      </div>
    )}

    {activeProject.brief._meta && (
      <div data-testid="brief-meta" className="pt-3 border-t border-gray-800 text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
        {activeProject.brief._meta.model && <span>Model: {activeProject.brief._meta.model}</span>}
        {typeof activeProject.brief._meta.temperature === 'number' && <span>Temp: {activeProject.brief._meta.temperature}</span>}
        {typeof activeProject.brief._meta.tokens === 'number' && <span>{activeProject.brief._meta.tokens} tokens</span>}
        {activeProject.brief._meta.mocked && (
          <span className="text-amber-500">⚠ Mocked response — no live watsonx.ai credentials configured</span>
        )}
      </div>
    )}
  </div>
)}
```

Add a test in `BriefBuilder.test.jsx` (new `it`, don't touch the existing
three) that resolves `generateBrief` with a FULL brief object (all fields
populated, `_meta.mocked: false`) and asserts the deliverables/constraints/
risk_flags/meta sections render; and a second new test with `_meta.mocked: true`
asserting the mocked-caveat text appears.

## Step 3: `ProvenanceLedger.jsx` — expand each event row

Current event list item only shows `actorType`/`action`/`component`. Add a
click-to-expand detail row per event. Track expanded state with something
like `const [expandedId, setExpandedId] = useState(null)`. On the existing
`<li data-testid="provenance-event">`, add a toggle control
(`data-testid="event-detail-toggle"`) and, when expanded for that event's
id, render a detail block (`data-testid="event-detail"`) showing
`formatTimestamp(e.timestamp)`, `e.actorId`, and `e.metadata` fields present
(`contentLength`, and for AI events whatever else the server attached —
render generically: `Object.entries(e.metadata ?? {}).map(...)` rather than
hardcoding specific key names, since the exact metadata shape differs
between human and AI events). Guard against `e.timestamp`/`e.metadata` being
absent (existing test fixtures omit them) — the toggle should still work,
just show nothing for missing fields rather than "undefined."

Add a new test: an event with real `timestamp`/`actorId`/`metadata`,
clicking `event-detail-toggle` reveals `event-detail` with the formatted
timestamp text present.

## Step 4: `ProvenanceLedger.jsx` — certificate preview

Add a `data-testid="preview-certificate-btn"` button (separate from the
existing "Download signed certificate" button — different handler, doesn't
touch that button's behavior) that calls `getCertificate(activeProject.id)`
and stores the result in new local state, rendering a
`data-testid="certificate-preview"` card with `formatTimestamp(generatedAt)`,
`algorithm`, `chainHead` truncated the same way `HashChainDiagram.jsx`
already truncates hashes (`.slice(0, 8)`), `disclaimer`, and `events.length`.

Add a test: clicking the preview button calls `getCertificate` and renders
the summary card with the mocked cert's fields.

## Step 5: `Home.jsx` — project `createdAt`

Current effect discards `ensureProject`'s resolved value entirely. Add local
state and consume it:

```jsx
const [createdAt, setCreatedAt] = useState(null);

useEffect(() => {
  ensureProject({ id: activeProject.id, title: activeProject.title })
    .then(({ project }) => setCreatedAt(project.createdAt))
    .catch(() => {});
  getProvenance(activeProject.id)
    .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
    .catch(() => {});
}, [activeProject.id, activeProject.title, setProvenance]);
```

Render `formatTimestamp(createdAt)` under the header, e.g. "Started {date}"
— guarded (`{createdAt && ...}`) since it's `null` until the fetch resolves.
Add `data-testid="project-created-at"` on that element.

Also (Step from the same page): append `formatTimestamp(e.timestamp)` to
the existing `title={...}` hover attribute already on each
`data-testid="contribution-segment"` div — trivial, no test touches this
attribute, just extend the existing template string when `e.timestamp` exists.

Add a test asserting `project-created-at` renders the formatted date from a
mocked `ensureProject` resolution.

## Step 6: `VerifyCertificate.jsx` — show the uploaded certificate's own data

Inside `handleFile`, the parsed `certificate` variable already has
everything needed. Lift it into state and render a summary as a new sibling
block *inside* the existing `data-testid="verify-result"` div, placed after
the existing `role="status"` div and `<ul>` — do not modify those two
existing nodes at all:

```jsx
const [certificate, setCertificate] = useState(null);

// inside handleFile, alongside setResult(verification):
setCertificate(parsedCertificate); // wherever `const certificate = JSON.parse(text)` currently is — rename the local var if needed to avoid shadowing your new state variable
```

```jsx
{certificate && (
  <div data-testid="certificate-summary" className="mt-4 pt-4 border-t border-gray-800 text-xs text-gray-500 space-y-1">
    {certificate.generatedAt && <p>Generated: {formatTimestamp(certificate.generatedAt)}</p>}
    <p>Algorithm: {certificate.algorithm}</p>
    {certificate.chainHead && <p>Chain head: {certificate.chainHead.slice(0, 8)}…</p>}
    <p>{certificate.events?.length ?? 0} event(s)</p>
  </div>
)}
```

Add a test: uploading a certificate with realistic top-level fields
(`generatedAt`, `algorithm`, `chainHead`, `events: [...]`) shows
`certificate-summary` with those values, without altering the existing
valid/invalid-result test assertions.

## Step 7: Verify after every file

Run `npx vitest run --root client` after each file, not only at the end.

## Step 8: Full verification

Run `npm test` from the repo root — must stay green, same-or-higher test
count, server suite completely untouched (zero server files in this task).

Then start both dev servers, seed a real project with a real Granite-
generated brief and at least 2 real events (same `curl` seeding pattern used
throughout this project's manual verification steps — see any prior
`*-for-ibm-bob.md` brief for the exact commands), and in a real browser:
confirm the full brief fields render, the event-detail toggle works, the
certificate preview matches what actually downloads, and the Home page shows
a real created-date. Describe this in your final report.

## Definition of Done

- All six additions render real data, every new field individually guarded
  against being absent.
- No existing test assertion changed or weakened — only new tests added.
- No new `role="status"` or `role="alert"` element added anywhere.
- `VerifyCertificate.jsx`'s existing `role="status"` div's className and
  text are untouched.
- `npx vitest run --root client` and `npm test` from the repo root both
  fully green.
- Real browser check described in your final report.

## Commit

```
git add client/src/lib/format.js client/src/lib/format.test.js client/src/pages/BriefBuilder.jsx client/src/pages/BriefBuilder.test.jsx client/src/pages/ProvenanceLedger.jsx client/src/pages/ProvenanceLedger.test.jsx client/src/pages/Home.jsx client/src/pages/Home.test.jsx client/src/pages/VerifyCertificate.jsx client/src/pages/VerifyCertificate.test.jsx
git commit -m "feat(client): surface real data already fetched but discarded across all four pages

Brief Builder only rendered brief.title/audience despite the server
returning the full Granite output (medium, tone, constraints, deliverables,
risk_flags, _meta); Provenance Ledger's event list only showed
actorType/action/component despite every event having a real timestamp,
actorId, and metadata; Home discarded ensureProject's createdAt entirely;
Verify Certificate never displayed the uploaded certificate's own fields
(generatedAt, algorithm, chainHead, disclaimer) despite fully parsing them.
All additions render real, already-available data -- no new server
endpoints, no fabricated content.

Built with IBM Bob."
```
