# Task for IBM Bob: Interactive "Simulate Tampering" Button + Visual Hash-Chain Diagram

## Context

The tamper-detection demo — the single most dramatic part of StoryForge's
pitch — currently requires running a raw SQL command in a terminal (see
`docs/superpowers/plans/2026-07-16-video-script.md`'s recording checklist).
A judge exploring the live demo alone can never trigger it; they only ever
see the happy-path green "✓ Ledger verified" state. This task makes the
core value prop something anyone can experience themselves, live, in the
browser, plus makes the abstract "hash-chained" claim visually legible
instead of just a text label.

**Two features, built together because they compound:**
1. A **"Simulate Tampering" button** on the Provenance Ledger page that
   locally mutates a copy of the real ledger data and re-runs real
   verification against it — showing the ledger flip from verified to
   broken, without ever writing anything to the actual server or database.
2. A **visual hash-chain diagram** — events rendered as connected nodes
   instead of a flat list, so watching the tamper simulation means watching
   an actual link in the chain visibly break.

## Why this must be client-side-only, not a real server mutation

Do NOT build this by adding a server endpoint that corrupts real ledger
rows. This is a **public, live, shared demo deployment** — a server-side
"tamper" endpoint would let any visitor corrupt data other visitors are
looking at. Instead, reuse `client/src/lib/certificateVerifier.js`'s
already-built, already-tested `verifyCertificateInBrowser()` function
(built for the offline certificate verifier — see
`docs/superpowers/plans/2026-07-16-offline-certificate-verifier-for-ibm-bob.md`)
entirely client-side:

1. `ProvenanceLedger.jsx` already fetches `verification` via
   `verifyProvenance(activeProject.id)`, whose response (confirmed by
   reading `server/routes/provenance.js`'s `/verify` handler) includes
   `signature` and `publicKey` fields, not just `valid`/`brokenAt`.
2. On "Simulate Tampering," deep-clone the real `events` array from
   `useProvenanceStore()`, mutate one field of the first event (e.g. its
   `action` to `'HACKED'`), and construct a certificate-shaped object:
   `{ algorithm: 'ed25519', events: mutatedEvents, signature: verification.signature, publicKey: verification.publicKey }`.
3. Pass that to `verifyCertificateInBrowser()` (already imported from
   `../lib/certificateVerifier.js`) and render its result as the
   **simulated** state — clearly, unmistakably labeled as a local
   simulation, never presented as if it altered the real record.

This is honest and technically real: it's genuinely re-running the actual
verification algorithm against genuinely mutated data, using the exact
same code path the real server-independent certificate verifier uses. It
just never persists anywhere.

## Files You'll Touch

- Modify: `client/src/pages/ProvenanceLedger.jsx`
- Modify: `client/src/pages/ProvenanceLedger.test.jsx`
- Create: `client/src/components/HashChainDiagram.jsx`
- Create: `client/src/components/HashChainDiagram.test.jsx`
- Do NOT touch: `client/src/lib/certificateVerifier.js` (reuse its existing
  export, don't modify it), any server file, `client/src/pages/Home.jsx`,
  `client/src/pages/VerifyCertificate.jsx`, `client/src/pages/BriefBuilder.jsx`.

## Do Not Break

- Existing `data-testid="provenance-event"` list must stay exactly as-is
  (same events, same content) — you're adding the diagram *above* it, not
  replacing it. `ProvenanceLedger.test.jsx`'s existing
  `getAllByTestId('provenance-event')` assertion must keep passing
  unmodified.
- `role="status"` stays on the real verification banner's element; when
  showing the simulated state, use a visually and semantically distinct
  element (see Step 2) so a screen reader / test querying `role="status"`
  still gets the *real* ledger state by default, not a simulated one.
- `data-testid="human-pct"`, `data-testid="signed-indicator"`,
  `data-testid="signing-caveat"` all stay exactly as they are today.
- `'Download signed certificate'` button text and behavior unchanged.

## Step 1: Build `HashChainDiagram.jsx`

A presentational component, no data fetching of its own:

```jsx
export default function HashChainDiagram({ events, brokenAt }) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto py-4" data-testid="hash-chain-diagram">
      {events.map((e, i) => {
        const isBroken = brokenAt === e.id;
        return (
          <div key={e.id} className="flex items-center gap-1 shrink-0">
            {i > 0 && (
              <div
                data-testid={isBroken ? 'chain-link-broken' : 'chain-link'}
                className={`w-6 h-0.5 ${isBroken ? 'bg-red-500' : 'bg-gray-700'}`}
              />
            )}
            <div
              data-testid="chain-node"
              className={`flex flex-col items-center justify-center w-20 h-16 rounded-lg border px-2 shrink-0 ${
                isBroken
                  ? 'bg-red-950 border-red-700'
                  : e.actorType === 'ai'
                    ? 'bg-indigo-950 border-indigo-800'
                    : 'bg-gray-900 border-gray-800'
              }`}
            >
              <span className={`text-[10px] font-bold uppercase tracking-wide ${isBroken ? 'text-red-400' : e.actorType === 'ai' ? 'text-indigo-400' : 'text-gray-400'}`}>
                {e.actorType}
              </span>
              <span className="text-[10px] font-mono text-gray-500 mt-1 truncate w-full text-center">
                {e.entryHash ? e.entryHash.slice(0, 8) : '········'}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

(This is a working starting point, not gospel — adjust sizing/spacing to
fit visually with the rest of the dark theme already established in
`ProvenanceLedger.jsx`, but keep the `data-testid`s exactly as shown:
`hash-chain-diagram`, `chain-node`, `chain-link`, `chain-link-broken`.)

Write `HashChainDiagram.test.jsx`: renders one `chain-node` per event
passed in; when `brokenAt` matches an event's id, that event's connecting
link has `data-testid="chain-link-broken"` instead of `chain-link`, and no
other link does.

## Step 2: Wire the tamper simulation into `ProvenanceLedger.jsx`

Add state and a handler:

```jsx
import { verifyCertificateInBrowser } from '../lib/certificateVerifier.js';
import HashChainDiagram from '../components/HashChainDiagram.jsx';

// ...inside the component:
const [simulatedTamper, setSimulatedTamper] = useState(null);

async function handleSimulateTamper() {
  const mutatedEvents = events.map((e, i) => (i === 0 ? { ...e, action: 'HACKED' } : e));
  const result = await verifyCertificateInBrowser({
    algorithm: 'ed25519',
    events: mutatedEvents,
    signature: verification?.signature,
    publicKey: verification?.publicKey,
  });
  setSimulatedTamper(result);
}

function handleResetSimulation() {
  setSimulatedTamper(null);
}
```

Render logic: when `simulatedTamper` is set, show it in a **visually
distinct** banner (e.g. amber/orange accent, dashed border — NOT the same
green/red styling as the real banner, to avoid any ambiguity) with copy
that's unmistakable, e.g.:

> ⚠ SIMULATED — this mutates a local copy only. The real record on the
> server is unaffected. [Reset]

The real verification banner (with `role="status"`) should still render
underneath or be hidden while simulating — your call on exact layout, but
never let the simulated result overwrite or masquerade as the real
`role="status"` banner's content.

Add the "Simulate Tampering" button near the existing "Download signed
certificate" button, disabled when `events.length === 0`.

Render `<HashChainDiagram events={events} brokenAt={simulatedTamper ? simulatedTamper.brokenAt : verification?.brokenAt ?? null} />` above the existing event list.

## Step 3: Test the new behavior

In `ProvenanceLedger.test.jsx`, add `vi.mock('../lib/certificateVerifier.js', () => ({ verifyCertificateInBrowser: vi.fn() }))` (matching the existing `apiClient.js` mock pattern in this same file) and add tests:

- Clicking "Simulate Tampering" calls `verifyCertificateInBrowser` with an
  `events` array where the first event's `action` differs from the
  original real event's `action` — proving it mutated a copy, not the
  original.
- After clicking, the mocked simulated result (e.g.
  `{ valid: false, chainValid: false, signatureValid: true, brokenAt: 'e1' }`)
  renders the amber "SIMULATED" banner with that `brokenAt` value.
- Confirm no `apiClient` function (`getProvenance`, `verifyProvenance`,
  `getCertificate`) is called as a result of clicking "Simulate Tampering"
  — proving nothing touches the server.
- Clicking "Reset" after simulating returns to showing the real
  `verification` state.

## Step 4: Verify

Run `npx vitest run --root client`. Then start both dev servers, seed a
real project with at least 2 real events (via the actual UI or `curl`,
same pattern used throughout this project's manual verification steps),
and in a real browser: confirm the chain diagram renders one node per real
event, click "Simulate Tampering," confirm the diagram's corresponding
link turns red and the amber simulated banner appears, click "Reset,"
confirm it returns to the real green/red state. Describe this real
browser check in your final report.

Run `npm test` from the repo root — must stay green, server suite
completely unaffected (zero server files touched).

## Definition of Done

- `HashChainDiagram.jsx` renders real events as connected nodes; a broken
  link renders visibly differently (red) when `brokenAt` is set.
- "Simulate Tampering" mutates a **local copy only** — verified by your
  test asserting no `apiClient` function is called.
- The simulated result is visually and textually unmistakable from the
  real ledger state — a user could never confuse the two.
- All existing `ProvenanceLedger.test.jsx` assertions still pass unmodified.
- `npx vitest run --root client` and `npm test` from the repo root both
  fully green.
- Your report includes a real browser walkthrough of the tamper simulation
  actually working, not just passing tests.

## Commit

```
git add client/src/pages/ProvenanceLedger.jsx client/src/pages/ProvenanceLedger.test.jsx client/src/components/HashChainDiagram.jsx client/src/components/HashChainDiagram.test.jsx
git commit -m "feat(client): interactive tamper simulation + visual hash-chain diagram

The tamper-detection demo previously required a terminal and a raw SQL
command -- a judge exploring the live demo alone could never trigger it.
Adds a 'Simulate Tampering' button that mutates a local copy of the real
ledger and re-runs the existing verifyCertificateInBrowser() verification
against it (reused unmodified from the offline certificate verifier),
never touching the real server or shared demo data. Adds a visual
hash-chain diagram (events as connected nodes) so the simulation shows an
actual link breaking, not just a text status change.

Built with IBM Bob."
```
