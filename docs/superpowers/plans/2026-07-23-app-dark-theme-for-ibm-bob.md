# Task for IBM Bob: Bring the App Itself Up to the Landing Page's Visual Bar

## Context

`client/src/pages/Landing.jsx` (already shipped — see
`docs/superpowers/plans/2026-07-23-landing-page-for-ibm-bob.md`) established
a real visual identity for StoryForge: dark background (`bg-gray-950`),
bold oversized typography, indigo accent, confident spacing. It works — it's
a genuine step up from the plain, default-looking app that existed before it.

The problem: clicking "Try the Live Demo" on that landing page drops the
visitor straight into the **old light theme** — white backgrounds, small
text, the nav sidebar from before the landing page existed. The transition
reads as two different projects stitched together, not one confident
product. This task closes that gap: bring the actual app (the nav shell and
all four pages) up to the landing page's visual language, so "Try the Live
Demo" feels like scrolling further into the same product, not landing
somewhere else entirely.

**This is a visual-only task.** No data flow, no API calls, no test
assertions on text content should change. Every existing behavior stays
identical — only the look changes.

## Files You'll Touch

- Modify: `client/src/App.jsx` (the nav shell / `main` wrapper only — do
  NOT touch the `Landing` import or the `view === 'landing'` branch, which
  is already correct and already shipped)
- Modify: `client/src/pages/Home.jsx`
- Modify: `client/src/pages/BriefBuilder.jsx`
- Modify: `client/src/pages/ProvenanceLedger.jsx`
- Modify: `client/src/pages/VerifyCertificate.jsx`
- Do NOT touch: `client/src/pages/Landing.jsx` (already correct, don't
  "improve" it further as part of this task), any test file, any file
  under `client/src/lib/` or `client/src/store/`, any server file.

## Do Not Break — read this before touching anything

This is the same hard constraint list from the previous UI-polish cycle,
still fully in force. Every one of these is asserted by a passing test.
A dark background is not an excuse to loosen any of them:

- `VerifyCertificate.jsx`'s result `<div role="status">` element's
  `className` must still **literally contain the substring** `text-green-600`
  (valid case) and `text-red-600` (invalid case) — `VerifyCertificate.test.jsx`
  checks `.className.toContain(...)` directly. You can add more classes for
  dark-background contrast/glow if needed, but these two exact class names
  must remain present verbatim — don't swap them for `text-green-400` or
  similar, even if it would look better against a dark background. (In
  practice, plain `text-green-600` / `text-red-600` read fine on a dark
  surface — no real design compromise here.)
- Exact button/link text: `'Generate with Granite'`, `'Generating…'` (real
  ellipsis character), `'Download signed certificate'`. Restyle freely,
  don't reword.
- Every `data-testid` stays present with its exact value: `rough-idea`,
  `brief-output`, `home-pct`, `human-pct`, `signed-indicator`,
  `signing-caveat`, `certificate-file-input`, `verify-result`.
- `role="status"` and `role="alert"` stay on the same elements they're on
  today.
- `App.jsx`'s nav button text stays exactly `home`, `brief`, `provenance`,
  `verify` (lowercase, matching the `PAGES` object's keys).
- The literal text `"StoryForge"` must still appear somewhere in the app
  shell — `App.test.jsx` asserts on it.
- Dynamic text like `{activeProject.title}` (renders as "Meridian Brand
  Campaign" in tests) must stay a live expression, not hardcoded text.

## Step 1: Establish the dark app-shell visual language

Match `Landing.jsx`'s palette exactly, don't invent a new one:
- Page/body background: `bg-gray-950` (same as the landing page)
- Card/surface background: `bg-gray-900` with `border-gray-800` (the dark
  equivalent of the current `bg-white border-gray-200` cards)
- Body text: `text-gray-100` / `text-gray-300` for secondary text (same as
  landing's subhead treatment)
- Accent: indigo, same shades already used in `Landing.jsx`
  (`text-indigo-400`, `bg-indigo-600` for primary actions)
- Headings: bold, same weight/tracking treatment as the landing page's
  section heading ("Real output from the live deployment" — `text-2xl
  font-bold tracking-tight`), not the smaller/lighter headings currently in
  these pages

## Step 2: Update the app shell in `App.jsx`

Current nav/main block (inside the `view !== 'landing'` branch):
```jsx
<div className="flex min-h-screen bg-gray-50">
  <nav className="w-52 bg-white border-r border-gray-200 p-5 flex flex-col gap-1">
    <div className="text-base font-bold text-gray-900 mb-5 tracking-tight">StoryForge</div>
    {Object.keys(PAGES).map((key) => (
      <button
        key={key}
        className={`block text-left w-full px-3 py-2 rounded text-sm font-medium transition-colors ${
          page === key
            ? 'bg-indigo-50 text-indigo-700'
            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
        }`}
        onClick={() => setPage(key)}
      >
        {key}
      </button>
    ))}
  </nav>
  <main className="flex-1 overflow-auto">
    <Page />
  </main>
</div>
```

Convert to the dark palette from Step 1 — dark page background, dark nav
surface, indigo active-state highlight (keep the same active/inactive
logic, just restyle the colors), `StoryForge` wordmark styled consistently
with the landing page's wordmark (`text-indigo-400 font-extrabold`). Keep
the exact same structure, state, and button behavior — this is a
`className`-only change.

## Step 3: Update each page

For each of `Home.jsx`, `BriefBuilder.jsx`, `ProvenanceLedger.jsx`,
`VerifyCertificate.jsx`: convert every `bg-white` card to `bg-gray-900
border-gray-800`, every light heading/body text color to the dark-mode
equivalents from Step 1, and give each page's main heading the bolder
landing-page-style treatment. Specific things worth doing without touching
any logic, test-asserted text, or the hard constraints above:

- `Home.jsx`: the human-contribution stat card is the headline number of
  the whole product — give it real visual weight against the dark
  background (larger text, the indigo accent already used, keep the
  progress bar but restyle its track/fill colors for dark mode).
- `BriefBuilder.jsx`: dark card, dark input borders (e.g. `border-gray-700
  bg-gray-800` for the textarea/inputs instead of `border-gray-300
  bg-white`), keep every `<label>` from the previous polish pass.
- `ProvenanceLedger.jsx`: the verified/tampered status banner currently
  uses `bg-green-50 border-green-200` / `bg-red-50 border-red-200` (light
  mode tints) — these need dark-mode equivalents (e.g. `bg-green-950
  border-green-800` / `bg-red-950 border-red-800`) so the banner doesn't
  look like a light rectangle awkwardly dropped onto a dark page. Same for
  the signed-indicator teal badge and the event-list cards.
- `VerifyCertificate.jsx`: same treatment for its result banner — dark
  equivalents of `bg-green-50`/`bg-red-50` behind the (unchanged)
  `text-green-600`/`text-red-600` text.

## Step 4: Verify after every file

Run `npx vitest run --root client` after each page you touch, not only at
the end — a dark-mode restyle is exactly the kind of change that can
accidentally catch a `data-testid` or a test-asserted class substring in a
find-and-replace. Catch regressions one file at a time.

## Step 5: Full verification, including a real browser check

Run `npm test` from the repo root — must stay at 135/135 (or higher if you
added anything), zero regressions, server suite completely unaffected
(this task touches zero server files).

Then start the dev servers (`npm run dev:server` and `npm run dev:client`)
and actually look at the result: load the landing page, click "Try the Live
Demo," and confirm the transition now feels continuous — same background
tone, same typography weight, same accent color — not a jump into a
different-looking product. Click through all four nav pages and confirm
each one reads as part of the same dark theme. Describe in your final
report what it actually looks like, not just that tests pass.

## Definition of Done

- App shell (`App.jsx`'s non-landing branch) and all four pages use the
  dark palette from Step 1, matching `Landing.jsx`'s visual language.
- Every item in "Do Not Break" verified true — especially the exact
  `text-green-600` / `text-red-600` substrings on `VerifyCertificate.jsx`'s
  status element.
- `npx vitest run --root client` and `npm test` from the repo root are both
  100% green, same-or-higher test count.
- You've actually clicked through the landing page → "Try the Live Demo" →
  all four nav pages in a real browser and can describe that the transition
  now feels visually continuous.

## Commit

```
git add client/src/App.jsx client/src/pages/Home.jsx client/src/pages/BriefBuilder.jsx client/src/pages/ProvenanceLedger.jsx client/src/pages/VerifyCertificate.jsx
git commit -m "style(client): bring the app shell and all four pages to the landing page's dark theme

The landing page (shipped separately) established a real visual identity --
dark background, bold typography, indigo accent -- but clicking 'Try the
Live Demo' dropped visitors into the old light theme, reading as two
different products stitched together. Converts the nav shell and all four
pages to the same dark palette, so the transition from pitch to product now
feels continuous. Cosmetic only -- no data flow, API calls, or
test-asserted text/attributes changed.

Built with IBM Bob."
```
