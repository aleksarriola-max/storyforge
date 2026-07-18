# Task for IBM Bob: Standalone, Browser-Only Certificate Verifier Page

## Context

StoryForge is a Node.js/Express + React app (npm workspaces: `server/`,
`client/`). Its core claim: when someone downloads a signed provenance
certificate from the app, they shouldn't have to trust StoryForge's server to
tell them it's genuine — they should be able to verify it themselves.

Right now, that claim is only half-true. The pure verification logic already
exists server-side (`server/services/verifyCertificate.js` — walks a
hash-chain via SHA-256, checks an Ed25519 signature via `node:crypto`), but
the only way to invoke it is by asking StoryForge's own server. A festival or
distributor handed a certificate file has no way to check it without coming
back to StoryForge and trusting it all over again.

**Your task: build a page where verification runs entirely in the browser —
zero network calls, zero server trust required.** Someone uploads a
certificate `.json` file; the page verifies it using nothing but the file
itself and the browser's built-in Web Crypto API.

**This has already been verified technically feasible** — do not re-litigate
whether it's possible, only implement it. On this project's dev machine,
Chrome (tested at `http://localhost`, a secure context) was confirmed via
direct browser evaluation to fully support: `crypto.subtle.digest('SHA-256',
...)`, `crypto.subtle.generateKey('Ed25519', ...)`, `crypto.subtle.sign` /
`crypto.subtle.verify` with `'Ed25519'`, and — critically — exporting a
generated key as `'spki'` and re-importing it, which is the exact operation
this feature needs (our certificates embed an SPKI PEM public key produced
by Node's `node:crypto`, and the browser must import that same DER
structure). All of this happened with zero external libraries — it's native
to the browser.

**One thing NOT yet verified, which is your job to check first:** whether
`jsdom` (this project's test environment for Vitest) supports the same Web
Crypto operations, so the new code can be unit-tested the same way everything
else in this codebase is (offline, fast, no live browser needed). If `jsdom`
does not support Ed25519 in `crypto.subtle`, don't guess — actually run a
throwaway test to check (`crypto.subtle.generateKey('Ed25519', ...)` inside a
Vitest test file, see if it works or throws), then adapt your test strategy:
if jsdom lacks support, test the pure canonicalization/parsing logic
directly (that part has no crypto dependency) and note in your report that
the full crypto round-trip needs a manual browser check instead of an
automated test — do not skip testing silently, name the gap explicitly.

## Files You'll Touch

- Create: `client/src/lib/certificateVerifier.js`
- Create: `client/src/lib/certificateVerifier.test.js`
- Create: `client/src/pages/VerifyCertificate.jsx`
- Create: `client/src/pages/VerifyCertificate.test.jsx`
- Modify: `client/src/App.jsx`
- Do NOT touch: any server file. This is a pure client-side feature — the
  whole point is that it works without the server being involved at all.

## Step 1: Check jsdom's Web Crypto support first

Before writing the real feature, write a tiny throwaway test to settle the
open question above:

```js
// scratch check — delete after running, don't commit this file
import { describe, it, expect } from 'vitest';

describe('jsdom crypto capability check', () => {
  it('supports SHA-256 digest', async () => {
    const bytes = new TextEncoder().encode('test');
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    expect(new Uint8Array(digest).length).toBe(32);
  });

  it('supports Ed25519 generateKey/sign/verify', async () => {
    const keyPair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
    const data = new TextEncoder().encode('hello');
    const sig = await crypto.subtle.sign('Ed25519', keyPair.privateKey, data);
    const ok = await crypto.subtle.verify('Ed25519', keyPair.publicKey, sig, data);
    expect(ok).toBe(true);
  });
});
```

Run it (`npx vitest run --root client`), see whether both pass. Record the
actual result in your final report — this determines your Step 3 test
strategy below.

## Step 2: Write `certificateVerifier.js` (TDD, but see the note on crypto tests)

This module ports three existing server functions to run in the browser via
Web Crypto instead of Node's `node:crypto`. For reference, the exact current
server-side implementations you're porting:

`server/services/hashChain.js` (canonicalize + walkChain — you're porting
the logic, not importing this file, since it uses `node:crypto`):

```js
function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

export function canonicalize(event) {
  return [
    event.id, event.projectId, event.timestamp, event.actorType,
    event.actorId ?? '', event.action, event.component ?? '',
    stableStringify(event.metadata ?? {}),
  ].join('\n');
}
```

`server/services/verifyCertificate.js` (the overall shape you're matching):

```js
export function verifyCertificate(certificate) {
  if (!certificate || !Array.isArray(certificate.events) || certificate.algorithm !== 'ed25519') {
    return { valid: false, chainValid: false, signatureValid: false, brokenAt: null };
  }
  const chain = walkChain(certificate.events);
  const head = certificate.events.length
    ? certificate.events[certificate.events.length - 1].entryHash
    : 'EMPTY';
  const signatureValid = verifySignature(head, certificate.signature, certificate.publicKey);
  return { valid: chain.valid && signatureValid, chainValid: chain.valid, signatureValid, brokenAt: chain.brokenAt };
}
```

Your browser port, `client/src/lib/certificateVerifier.js`, must produce the
exact same `{valid, chainValid, signatureValid, brokenAt}` shape and the
exact same verdict on the exact same input (this is your correctness bar —
see Step 4's acceptance test). Async throughout, since Web Crypto is
Promise-based unlike Node's synchronous `createHash`:

```js
function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function canonicalize(event) {
  return [
    event.id, event.projectId, event.timestamp, event.actorType,
    event.actorId ?? '', event.action, event.component ?? '',
    stableStringify(event.metadata ?? {}),
  ].join('\n');
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeEntryHash(event, prevHash) {
  return sha256Hex((prevHash ?? '') + '\n' + canonicalize(event));
}

async function walkChain(events) {
  let expectedPrev = null;
  for (const event of events) {
    if (event.prevHash !== expectedPrev) {
      return { valid: false, length: events.length, brokenAt: event.id };
    }
    if ((await computeEntryHash(event, event.prevHash)) !== event.entryHash) {
      return { valid: false, length: events.length, brokenAt: event.id };
    }
    expectedPrev = event.entryHash;
  }
  return { valid: true, length: events.length, brokenAt: null };
}

// The certificate's publicKey field is a PEM string in the exact format
// Node's key.export({ type: 'spki', format: 'pem' }) produces. crypto.subtle
// needs the raw DER bytes, not the PEM text — strip the header/footer/
// whitespace and base64-decode.
function pemToArrayBuffer(pem) {
  const base64 = pem
    .replace(/-----BEGIN PUBLIC KEY-----/, '')
    .replace(/-----END PUBLIC KEY-----/, '')
    .replace(/\s+/g, '');
  return base64ToArrayBuffer(base64);
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function verifySignature(head, signatureB64, publicKeyPem) {
  try {
    const keyData = pemToArrayBuffer(publicKeyPem);
    const key = await crypto.subtle.importKey('spki', keyData, 'Ed25519', true, ['verify']);
    const sigBytes = base64ToArrayBuffer(signatureB64);
    const dataBytes = new TextEncoder().encode(String(head));
    return await crypto.subtle.verify('Ed25519', key, sigBytes, dataBytes);
  } catch {
    return false;
  }
}

// Verify a self-contained provenance certificate ENTIRELY in the browser —
// no network calls, no server involved. Mirrors
// server/services/verifyCertificate.js's logic exactly, so a certificate the
// server considers valid verifies identically here.
export async function verifyCertificateInBrowser(certificate) {
  if (!certificate || !Array.isArray(certificate.events) || certificate.algorithm !== 'ed25519') {
    return { valid: false, chainValid: false, signatureValid: false, brokenAt: null };
  }
  const chain = await walkChain(certificate.events);
  const head = certificate.events.length
    ? certificate.events[certificate.events.length - 1].entryHash
    : 'EMPTY';
  const signatureValid = await verifySignature(head, certificate.signature, certificate.publicKey);
  return {
    valid: chain.valid && signatureValid,
    chainValid: chain.valid,
    signatureValid,
    brokenAt: chain.brokenAt,
  };
}
```

## Step 3: Test `certificateVerifier.js`

Follow whatever your Step 1 finding tells you:

**If jsdom supports Ed25519 in `crypto.subtle`:** write real tests using
actual generated keypairs (same pattern as the server's own
`verifyCertificate.test.js` — accepts a well-formed certificate; rejects a
mutated event; rejects a garbage signature; rejects a certificate signed by
an unrelated key; handles a malformed certificate without throwing; accepts
an empty-events certificate).

**If jsdom does NOT support it:** test `canonicalize`/`walkChain`'s pure
logic directly (export them for testing if needed, or test them indirectly
through crafted fixtures with pre-computed hashes), and explicitly note in
your final report that the signature-verification path needs a manual
browser check (covered by Step 4's real-certificate acceptance test) since
it can't run in the automated suite.

## Step 4: Acceptance test against a REAL certificate (do this regardless of Step 3's outcome)

This is the test that actually matters — not synthetic fixtures, a real
certificate your own running server produced:

1. Start the server (`npm run dev:server` from the repo root) and generate
   at least one brief + one provenance event for some project id (via the
   app UI or a direct `curl`/fetch to `POST /api/brief/generate` and
   `POST /api/provenance/:id`).
2. `GET /api/provenance/<that id>/certificate` and save the response JSON.
3. In a real browser (not jsdom), open the browser console on any page of
   the running client app and call
   `verifyCertificateInBrowser(<paste the certificate JSON>)` directly (or
   wire it into VerifyCertificate.jsx first — see Step 5 — and just use the
   UI). Confirm it returns `valid: true`.
4. Mutate one field in the saved JSON (e.g. change an event's `action`) and
   confirm the browser verifier now returns `valid: false` with the correct
   `brokenAt`.

Record this real-certificate result in your final report. This is the proof
that the browser port is byte-identical to the server's canonicalization,
not just internally self-consistent.

## Step 5: Build `VerifyCertificate.jsx`

```jsx
import { useState } from 'react';
import { verifyCertificateInBrowser } from '../lib/certificateVerifier.js';

export default function VerifyCertificate() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [fileName, setFileName] = useState(null);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const certificate = JSON.parse(text);
      const verification = await verifyCertificateInBrowser(certificate);
      setResult(verification);
    } catch (err) {
      setError('Could not read or parse that file as a StoryForge certificate: ' + err.message);
    }
  }

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-xl font-bold mb-2">Verify a Provenance Certificate</h1>
      <p className="text-sm text-gray-600 mb-4">
        Upload a certificate downloaded from StoryForge's Provenance Ledger.
        Verification runs entirely in this browser tab — the file is never
        sent to any server.
      </p>
      <input
        type="file"
        accept="application/json"
        onChange={handleFile}
        data-testid="certificate-file-input"
      />
      {fileName && <p className="text-xs text-gray-500 mt-2">Checked: {fileName}</p>}
      {error && <div role="alert" className="text-red-600 mt-4">{error}</div>}
      {result && (
        <div className="mt-4" data-testid="verify-result">
          <div role="status" className={`font-bold ${result.valid ? 'text-green-600' : 'text-red-600'}`}>
            {result.valid
              ? '✓ Certificate verified — chain intact and signature valid'
              : `✗ Verification failed${result.brokenAt ? ` at event ${result.brokenAt}` : ''}`}
          </div>
          <ul className="text-sm mt-2 space-y-1">
            <li>Chain integrity: {result.chainValid ? '✓ intact' : '✗ broken'}</li>
            <li>Signature: {result.signatureValid ? '✓ valid' : '✗ invalid'}</li>
          </ul>
          <p className="text-xs text-gray-500 mt-4">
            This confirms the certificate hasn't been altered since it was
            signed, and that the signature matches the public key embedded
            in the file itself. It does not verify who that public key
            belongs to — that requires obtaining the key through a channel
            you trust independently of this file.
          </p>
        </div>
      )}
    </div>
  );
}
```

Note the last paragraph: it's the same honest caveat already used elsewhere
in this app (see `client/src/pages/ProvenanceLedger.jsx`'s existing
`signing-caveat` text) — verification proves integrity relative to the
embedded key, not the key-holder's real-world identity. Keep this pattern;
don't let the UI overclaim.

## Step 6: Test `VerifyCertificate.jsx`

Mock `../lib/certificateVerifier.js` (same pattern as every other page test
in this codebase, e.g. `client/src/pages/ProvenanceLedger.test.jsx`) and
cover: a valid-result render, an invalid-result render (showing `brokenAt`),
and a malformed-file error render (mock the file's `.text()` to return
non-JSON, confirm the error message shows rather than a crash).

## Step 7: Wire into navigation

`client/src/App.jsx` currently:

```jsx
import { useState } from 'react';
import Home from './pages/Home.jsx';
import BriefBuilder from './pages/BriefBuilder.jsx';
import ProvenanceLedger from './pages/ProvenanceLedger.jsx';

const PAGES = { home: Home, brief: BriefBuilder, provenance: ProvenanceLedger };
```

Add the import and one entry to `PAGES` (the nav bar is generated from
`Object.keys(PAGES)`, so this alone adds it to the sidebar — no other
change needed):

```jsx
import { useState } from 'react';
import Home from './pages/Home.jsx';
import BriefBuilder from './pages/BriefBuilder.jsx';
import ProvenanceLedger from './pages/ProvenanceLedger.jsx';
import VerifyCertificate from './pages/VerifyCertificate.jsx';

const PAGES = { home: Home, brief: BriefBuilder, provenance: ProvenanceLedger, verify: VerifyCertificate };
```

Run `npx vitest run src/App.test.jsx --root client` to confirm the existing
`App.test.jsx` (which only asserts the "StoryForge" heading renders) still
passes unmodified.

## Step 8: Full verification

Run `npm run test -w client` and `npm test` from the repo root — everything
must be green, including whatever new tests you added. No server file should
show as changed in `git status`.

## Definition of Done

- `client/src/lib/certificateVerifier.js` exports
  `verifyCertificateInBrowser(certificate)` returning the exact
  `{valid, chainValid, signatureValid, brokenAt}` shape, computed entirely
  via `crypto.subtle` — no `fetch` calls anywhere in this file.
- Your report states plainly whether jsdom supported the crypto operations
  for automated testing, and what you did either way.
- Step 4's real-certificate acceptance test passed: a certificate downloaded
  from the actual running server verifies as `valid: true` in the browser
  port, and a single mutated field correctly flips it to `valid: false` with
  the right `brokenAt`.
- `VerifyCertificate.jsx` is reachable from the sidebar nav (`verify` entry)
  and its own tests pass.
- `npm test` from the repo root is fully green, and `git status` shows no
  server-side files touched.

## Commit

```
git add client/src/lib/certificateVerifier.js client/src/lib/certificateVerifier.test.js client/src/pages/VerifyCertificate.jsx client/src/pages/VerifyCertificate.test.jsx client/src/App.jsx
git commit -m "feat(client): standalone browser-only certificate verifier

Verification runs entirely client-side via the Web Crypto API (SHA-256 +
Ed25519), ported from server/services/hashChain.js and verifyCertificate.js.
No network call is made — a third party (a festival, a distributor, a judge)
can verify a downloaded certificate without trusting StoryForge's server at
all, closing the gap between the app's 'verify it yourself' claim and what
was actually possible before this change.

Built with IBM Bob."
```
