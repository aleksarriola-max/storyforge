# Task for IBM Bob: Close the "No Way to Log a Human Event" Gap

## Context

StoryForge's entire pitch is about tracking human vs. AI contribution — but
there is currently **no way to log a human-authored provenance event
through the UI at all**. `server/routes/provenance.js` has a fully working,
tested, auth-protected `POST /:projectId` endpoint (accepts `action`,
`component`, `metadata`, `content`; always sets `actorType: 'human'` and
derives `actorId` from the authenticated principal server-side — a client
cannot forge either field), but `client/src/lib/apiClient.js` has no
wrapper function for it, and no page has a form that calls it. Every event
that has ever existed in any demo of this app came from Brief Builder's AI
path — logged only ever via manual `curl` calls during development testing,
never through the product itself. This task closes that gap.

**This is a companion task to a separate brief**
(`2026-07-24-surface-real-data-for-ibm-bob.md`, if it's been handed to you
separately) which is purely additive display work on the same page. If both
land, this one should build on top of whatever that one already changed in
`ProvenanceLedger.jsx` — read the file fresh before starting rather than
assuming its current shape from this brief alone.

## Files You'll Touch

- Modify: `client/src/lib/apiClient.js`
- Create: `client/src/components/LogEventForm.jsx`
- Create: `client/src/components/LogEventForm.test.jsx`
- Modify: `client/src/pages/ProvenanceLedger.jsx`
- Modify: `client/src/pages/ProvenanceLedger.test.jsx`
- Do NOT touch: any server file (the endpoint this uses already exists and
  is already tested — `server/test/provenance.route.test.js`), `Home.jsx`,
  `BriefBuilder.jsx`, `VerifyCertificate.jsx`.

## Do Not Break — read before touching anything

`ProvenanceLedger.test.jsx` does **unscoped** `screen.getByRole('status')`
in multiple tests, expecting to match exactly one element (the existing
verification banner). If your new form introduces a second `role="status"`
element anywhere on this page, every one of those existing tests breaks
with an ambiguous-match error the moment your form is mounted alongside
them. Same reasoning for `role="alert"`.

- **Success confirmation after logging an event must use a plain
  `data-testid="log-event-success"` — never `role="status"`.**
- **Submit errors must reuse the page's existing `error` state / existing
  `role="alert"` block — never a second `role="alert"` element.**
- `data-testid="simulate-tamper-btn"`'s existing test asserts clicking it
  calls `verifyCertificateInBrowser` and does **not** call any `apiClient`
  function. Your new form is a fully separate control with its own handler
  — don't let the two interact or share state in a way that could make that
  test's assumptions stop holding.
- `data-testid="provenance-event"` must stay the single per-event list-item
  container — this form adds a new event to the *list* (via a normal
  re-fetch), it doesn't change how each item renders.

## Step 1: `apiClient.js` — add `logProvenanceEvent`

Current file's existing pattern (`generateBrief`, `ensureProject`) both use
`AUTH_TOKEN` from `./authToken.js` and the same `res.ok`/`json.error`
handling. Add, following that exact pattern:

```js
export async function logProvenanceEvent({ projectId, action, component, metadata, content }) {
  const res = await fetch(`${BASE}/provenance/${projectId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH_TOKEN}` },
    body: JSON.stringify({ action, component, metadata, content }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to log event');
  return json;
}
```

No server changes — this calls the existing, already-tested
`POST /api/provenance/:projectId` route as-is.

## Step 2: `client/src/components/LogEventForm.jsx`

A self-contained form component (matching the existing precedent of
`HashChainDiagram.jsx` being its own file rather than inlined into the
page). Minimal fields mapping straight onto the real request body:

- `action` (required text input, e.g. "edit", "review", "draft")
- `component` (optional text input)
- `content` (optional textarea) — real submitted text. The server derives
  `metadata.contentLength` from this server-side (any client-supplied
  `contentLength` is explicitly stripped per `server/routes/provenance.js`)
  — so submitting real content is what gives the logged event genuine
  weight in the contribution metric, instead of the default weight of `1`.

Props: accept `projectId` and an `onLogged` callback (called after a
successful submit, so the parent page can re-fetch — see Step 3, don't have
this component recompute or guess the contribution percentage itself).

```jsx
import { useState } from 'react';
import { logProvenanceEvent } from '../lib/apiClient.js';

export default function LogEventForm({ projectId, onLogged }) {
  const [action, setAction] = useState('');
  const [component, setComponent] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(false);
    try {
      await logProvenanceEvent({ projectId, action, component: component || undefined, content: content || undefined });
      setAction('');
      setComponent('');
      setContent('');
      setSuccess(true);
      onLogged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form data-testid="log-event-form" onSubmit={handleSubmit} className="bg-gray-900 border border-gray-800 rounded-xl p-5 shadow-xl shadow-black/30 space-y-3">
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-1">Log a human contribution</p>
      <input
        data-testid="log-event-action"
        required
        placeholder="What did you do? (e.g. edit, draft, review)"
        value={action}
        onChange={(e) => setAction(e.target.value)}
        className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-2.5 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 placeholder:text-gray-600"
      />
      <input
        data-testid="log-event-component"
        placeholder="Which part? (optional, e.g. treatment, voiceover)"
        value={component}
        onChange={(e) => setComponent(e.target.value)}
        className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-2.5 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 placeholder:text-gray-600"
      />
      <textarea
        data-testid="log-event-content"
        placeholder="Paste or describe the actual content (optional — determines this event's real weight in the contribution metric)"
        rows={3}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-2.5 text-sm resize-none focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 placeholder:text-gray-600"
      />
      <div className="flex items-center gap-3">
        <button
          data-testid="log-event-submit"
          type="submit"
          disabled={submitting || !action}
          className="bg-indigo-600 text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150"
        >
          {submitting ? 'Logging…' : 'Log human event'}
        </button>
        {success && <span data-testid="log-event-success" className="text-sm text-green-500">✓ Logged</span>}
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
    </form>
  );
}
```

(A working starting point — adjust styling to match whatever
`ProvenanceLedger.jsx` currently looks like when you actually open it,
especially if the companion "surface real data" brief already landed and
changed things. Keep every `data-testid` exactly as listed above regardless
of styling changes.)

Write `LogEventForm.test.jsx` (mock `../lib/apiClient.js`'s
`logProvenanceEvent`): submitting calls it with the entered values and the
given `projectId`; on success, calls `onLogged`, shows
`data-testid="log-event-success"`, and clears the inputs; on failure, shows
the error message as plain text (NOT `role="alert"` — this component has no
opinion about ARIA roles, that's the parent page's job per the "Do Not
Break" constraint) and does not call `onLogged`; the submit button is
disabled while `action` is empty and while a submit is in flight.

## Step 3: Wire it into `ProvenanceLedger.jsx`

Read the current file first (it may already differ from what's described in
this brief if the companion display brief landed first). Add:

```jsx
import LogEventForm from '../components/LogEventForm.jsx';
```

Render `<LogEventForm projectId={activeProject.id} onLogged={handleEventLogged} />` somewhere sensible on the page (e.g. above the event list, near the download/simulate-tamper controls — your call on exact placement, just don't nest it inside anything that would break its own `data-testid` queries).

`handleEventLogged` should **re-run the existing fetch logic already in the
page's mount effect** — don't hand-compute a new percentage or event list
client-side, that would risk drifting from the server's actual computation
and violates this project's "never trust a client-side approximation of a
server-computed value" rule (see the FK-hardening and weighted-contribution-metric
briefs earlier in `docs/superpowers/plans/` for why this rule exists). If
the existing effect's fetch logic isn't already extracted into a reusable
function, extract it into one (e.g. `refreshLedger()`) and call it both from
the effect and from `handleEventLogged`, rather than duplicating the fetch
calls.

## Step 4: Test the integration on `ProvenanceLedger.jsx`

Add a new test to `ProvenanceLedger.test.jsx`: after mount, fill and submit
the log-event form (mock `logProvenanceEvent` to resolve, and mock
`getProvenance`/`verifyProvenance` to return updated values on their *second*
call to simulate the post-log refresh), and assert the page's displayed
`human-pct` / event count reflects the new mocked values — proving the page
actually re-fetches rather than trusting the form's own state.

Also add: submitting the form does not throw or duplicate any
`role="status"`/`role="alert"` element (assert `getAllByRole('status')` and
`getAllByRole('alert')` — where present — each still return at most one
element after the form is used).

## Step 5: Verify

Run `npx vitest run --root client` after each file. Then `npm test` from the
repo root — must stay green, server suite untouched.

Then start both dev servers, seed a real project, and in a real browser:
fill out the log-event form with real content, submit, and confirm (a) a
new real event actually appears via a fresh page load or the ledger's own
re-fetch, (b) `humanContributionPct` on this page and ideally on Home
visibly changes to reflect it, and (c) the event you just logged shows
`actorType: 'human'` and the real `content.length` as its weight — not a
default of `1` — confirming the server-side weight derivation worked as
designed. Describe this real end-to-end check in your final report.

## Definition of Done

- `logProvenanceEvent` added to `apiClient.js`, matching the existing
  request/error-handling pattern exactly.
- `LogEventForm.jsx` calls it, shows success/error without introducing any
  second `role="status"` or `role="alert"` element on the host page.
- Submitting successfully triggers a real re-fetch of ledger state (not a
  client-side guess).
- All prior `ProvenanceLedger.test.jsx` assertions still pass unmodified.
- `npx vitest run --root client` and `npm test` from the repo root both
  fully green.
- Real end-to-end browser check (log a real event, see the real weight and
  percentage update) described in your final report.

## Commit

```
git add client/src/lib/apiClient.js client/src/components/LogEventForm.jsx client/src/components/LogEventForm.test.jsx client/src/pages/ProvenanceLedger.jsx client/src/pages/ProvenanceLedger.test.jsx
git commit -m "feat(client): add a way to log a human-authored event through the UI

StoryForge's core pitch is tracking human vs. AI contribution, but no page
could ever log a human event -- every event in every demo came from Brief
Builder's AI path, logged as human only via manual curl calls during
development. Adds logProvenanceEvent() to apiClient.js (calling the
existing, already-tested POST /api/provenance/:projectId route -- no server
changes) and a LogEventForm on the Provenance Ledger page. On success, the
page re-fetches real ledger state from the server rather than guessing the
new contribution percentage client-side.

Built with IBM Bob."
```
