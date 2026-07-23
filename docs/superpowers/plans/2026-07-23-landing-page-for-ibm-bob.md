# Task for IBM Bob: A Real Marketing Landing Page for StoryForge

## Context

Right now, `https://storyforge-client-smoky.vercel.app` (the live demo link in
the README) drops a visitor directly into the working app — the same screen
they'd see *after* clicking a normal product's "Try it" button. There is no
front door: no pitch, no visual hook, nothing that sells the idea in the
first five seconds. A judge lands cold inside a tool with no context.

This was diagnosed by comparing StoryForge against two other real hackathon
submissions with dedicated landing pages (dark themes, bold typography,
product mockups, stat bars, clear CTAs) — and the gap is real: StoryForge
has a pitch in the README's prose, but nothing visual greets a first-time
visitor. This task closes that gap.

**Your job: build a real marketing landing page as the first thing a visitor
sees, with a "Try the Live Demo" button that reveals the actual working app
(the current nav + pages experience) in the same tab.** Not a separate
deployment, not a separate URL — one click transitions from pitch to product.

## Design direction — read this before writing any code

The current app UI (light background, default-looking Tailwind spacing,
no real branding) reads as generic. The landing page should NOT look like
an extension of that — it should look like a deliberate, confident product
page. Concretely:

- **Dark theme**: near-black background (`bg-gray-950` or similar), light
  text (`text-gray-100`/`text-gray-300` for body copy).
- **Keep indigo as the accent color** — it's already the app's brand color
  (buttons, active-nav highlight, stat numbers). Don't introduce a third
  color; make indigo do more work here (glow effects, gradient accents,
  bold highlighted words in the headline) rather than picking something new.
- **Bold, oversized typography for the headline** — this is the single
  biggest lever for "looks intentional" vs. "looks default." Go big
  (`text-5xl` to `text-7xl` range on desktop), tight tracking, heavy weight.
- **Real product screenshots, not an invented mockup.** Two real screenshots
  of the actual deployed app already exist at
  `client/public/marketing/provenance-ledger-real.png` and
  `client/public/marketing/verify-certificate-real.png` — genuine captures
  of the live Provenance Ledger (showing a real signed, verified event from
  an actual IBM Granite call) and the live browser-only certificate verifier
  (showing a real "✓ Certificate verified" result against a certificate the
  live server actually signed). Use these as real, honest proof — this
  project's whole design philosophy has been "never fabricate a claim or a
  result," and a landing page is not an exception. Do not create a fake
  phone-mockup or invented dashboard graphic.

## Files You'll Touch

- Create: `client/src/pages/Landing.jsx`
- Modify: `client/src/App.jsx`
- Do NOT touch: any existing page component's internals (`Home.jsx`,
  `BriefBuilder.jsx`, `ProvenanceLedger.jsx`, `VerifyCertificate.jsx`), any
  test file except as noted in Step 3, any server file. The two PNG assets
  already exist in `client/public/marketing/` — don't regenerate or replace
  them.

## Step 1: Understand the current app shell before changing it

Read `client/src/App.jsx` in full first. It currently renders the nav +
active page unconditionally on load:

```jsx
import { useState } from 'react';
import Home from './pages/Home.jsx';
import BriefBuilder from './pages/BriefBuilder.jsx';
import ProvenanceLedger from './pages/ProvenanceLedger.jsx';
import VerifyCertificate from './pages/VerifyCertificate.jsx';

const PAGES = { home: Home, brief: BriefBuilder, provenance: ProvenanceLedger, verify: VerifyCertificate };

export default function App() {
  const [page, setPage] = useState('home');
  const Page = PAGES[page];
  return (
    <div className="flex min-h-screen bg-gray-50">
      <nav className="w-52 bg-white border-r border-gray-200 p-5 flex flex-col gap-1">
        {/* ...nav buttons... */}
      </nav>
      <main className="flex-1 overflow-auto">
        <Page />
      </main>
    </div>
  );
}
```

Also read `client/src/App.test.jsx` — it currently does:
```jsx
render(<App />);
expect(screen.getByText('StoryForge')).toBeInTheDocument();
```
This test must keep passing. Your landing page needs to render the literal
text "StoryForge" somewhere (a logo/wordmark), which it naturally will if
you build a normal hero header.

## Step 2: Build `Landing.jsx`

A single self-contained component, no new dependencies (Tailwind only,
matching the rest of this codebase). Structure, mirroring the pattern that
worked in the reference sites: eyebrow badge → bold 3-line headline →
subhead → CTA row → stats bar → real product screenshots.

Exact copy to use (don't paraphrase away from this — it's been written
deliberately, mirroring the project's existing honest, specific voice from
the README rather than generic hackathon-pitch language):

**Eyebrow badge:** `IBM AI BUILDERS CHALLENGE 2026 · CREATIVE PROVENANCE`

**Headline** (three short lines, building to the punchline — large, bold):
```
No guessing.
No reconstructing.
Just proof.
```

**Subhead:**
> StoryForge logs every AI and human contribution to your creative work
> automatically, hash-chains and cryptographically signs the record, and
> lets anyone verify it themselves — offline, with zero trust required.

**CTA row** (three buttons/links):
- Primary: **"Try the Live Demo"** — calls the `onLaunch` prop (see Step 3),
  switching into the real app in the same tab. This is the whole point of
  this page; make it the most visually prominent element after the headline.
- Secondary: **"Watch the Demo"** — `href="#"` for now with an inline
  comment `{/* TODO: replace with the real video URL once recorded */}`.
  Don't invent a URL.
- Tertiary: **"View on GitHub"** — `href="https://github.com/aleksarriola-max/storyforge"`,
  `target="_blank" rel="noopener noreferrer"`.

**Stats bar** (three short stats, small caps or monospace-feeling, separated
by dots — mirroring the "$0 gas · 0% user fees · <1s settlement" pattern):
```
64% asked to prove AI use  ·  11% could  ·  <10 min to a signed certificate
```
(These are the same real, sourced numbers already in the README's
"Real-World Impact" section — Adobe Creative AI Survey, 2024. Don't alter
them.)

**Product proof section**, below the fold: both real screenshots, each with
a short honest caption underneath — not restating what's visible, but
naming what it proves:
- Under `provenance-ledger-real.png`: something like *"A real event, logged
  from an actual IBM Granite call — hash-chained and signed automatically."*
- Under `verify-certificate-real.png`: something like *"Verified entirely in
  the browser — zero network calls, zero server trust required."*

Reference the images as `<img src="/marketing/provenance-ledger-real.png" alt="..." />`
(Vite serves `client/public/` at the site root, so this path is correct
without any import).

## Step 3: Wire the landing page into `App.jsx`

Add a `view` state, defaulting to `'landing'`, that gates whether the
marketing page or the existing nav+page shell renders:

```jsx
import { useState } from 'react';
import Landing from './pages/Landing.jsx';
import Home from './pages/Home.jsx';
import BriefBuilder from './pages/BriefBuilder.jsx';
import ProvenanceLedger from './pages/ProvenanceLedger.jsx';
import VerifyCertificate from './pages/VerifyCertificate.jsx';

const PAGES = { home: Home, brief: BriefBuilder, provenance: ProvenanceLedger, verify: VerifyCertificate };

export default function App() {
  const [view, setView] = useState('landing');
  const [page, setPage] = useState('home');

  if (view === 'landing') {
    return <Landing onLaunch={() => setView('app')} />;
  }

  const Page = PAGES[page];
  return (
    <div className="flex min-h-screen bg-gray-50">
      {/* ...unchanged existing nav + main... */}
    </div>
  );
}
```

Don't change anything inside the existing nav/main block — copy it forward
exactly as it is today.

## Step 4: Verify against the existing test suite

Run `npx vitest run --root client`. `App.test.jsx` should still pass (the
landing page's wordmark satisfies its "StoryForge" text assertion). Every
other test file (`Home.test.jsx`, `BriefBuilder.test.jsx`,
`ProvenanceLedger.test.jsx`, `VerifyCertificate.test.jsx`) renders its page
component directly, not through `<App />`, so they're unaffected — confirm
this assumption is actually true by checking each file's first few lines
before assuming it, and note in your report if any of them turn out to
render `<App />` instead (in which case they'd need a click-through to
`view: 'app'` added, and you should do that rather than leave them broken).

Then run `npm test` from the repo root — full suite must stay green, server
tests completely unaffected (this task touches zero server files).

## Step 5: Manual check in a real browser

Start the client dev server (`npm run dev:client` — note this needs the
server running too via `npm run dev:server` for the "Try the Live Demo"
transition to show real, non-empty data once inside the app) and actually
look at the landing page. Confirm: the headline is genuinely large and bold
(not just technically present), both real screenshots render (broken image
icons would mean the path is wrong), and clicking "Try the Live Demo"
correctly reveals the existing app shell. Describe in your final report
what it actually looks like — don't just say "built the landing page."

## Definition of Done

- `client/src/pages/Landing.jsx` exists: dark theme, bold multi-line
  headline, the exact copy specified above, three CTAs, the real stats, and
  both real screenshots with honest captions.
- `client/src/App.jsx` shows the landing page first; "Try the Live Demo"
  transitions into the existing, unmodified app shell in the same tab.
- No fabricated screenshot, mockup, or invented data anywhere on the page —
  only the two real PNGs already in `client/public/marketing/`.
- `npx vitest run --root client` and `npm test` from the repo root are both
  fully green.
- Your report describes what the page actually looks like from a real
  browser check, not just that it compiles.

## Commit

```
git add client/src/pages/Landing.jsx client/src/App.jsx
git commit -m "feat(client): add a real marketing landing page as the app's front door

Visitors previously landed directly inside the working app with no pitch,
no visual hook, and no context -- diagnosed by comparing against other
hackathon submissions with dedicated landing pages. Adds a dark-themed
landing page (bold headline, real product screenshots from the live
deployment, sourced stats, three CTAs) as the first thing a visitor sees;
'Try the Live Demo' transitions into the existing app shell in the same tab.
No fabricated mockups -- both screenshots are genuine captures of the live
app (a real IBM Granite-generated, signed provenance event; a real
browser-only certificate verification against a certificate the live
server actually signed).

Built with IBM Bob."
```
