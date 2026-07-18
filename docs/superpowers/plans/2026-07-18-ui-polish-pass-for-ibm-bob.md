# Task for IBM Bob: Light Visual Polish Pass (No New Features, No Logic Changes)

## Context

StoryForge's UI is functional but visually bare — plain Tailwind utility
classes with no real branding treatment, spacing rhythm, or visual
hierarchy. It works, and every page has real test coverage, but it's about
to be shown directly on screen in a submission video. This task is a
**purely cosmetic pass**: better spacing, a real header/nav treatment,
consistent typography and color use. No new features, no new dependencies,
no restructuring of what data is fetched or how state flows, no copy
changes to any text a test asserts on.

**This is the highest-risk task of the three you've been given today**,
because visual changes are easy to verify by eye but easy to break silently
against automated tests that key off exact text or exact class names. Read
the "Do Not Break" list below before touching anything, and run the full
test suite after every file you touch, not just at the end.

## Files You'll Touch

- Modify: `client/src/App.jsx` (nav/layout shell only)
- Modify: `client/src/index.css` (safe to add custom CSS here if Tailwind
  utilities alone aren't enough, but prefer Tailwind classes)
- Modify: `client/src/pages/Home.jsx`
- Modify: `client/src/pages/BriefBuilder.jsx`
- Modify: `client/src/pages/ProvenanceLedger.jsx`
- Modify: `client/src/pages/VerifyCertificate.jsx`
- Do NOT touch: any `.test.jsx` file, any file under `client/src/lib/` or
  `client/src/store/`, `client/vite.config.js`, `client/package.json`
  (no new dependencies — Tailwind is already installed, use it).

## Do Not Break — read this before editing anything

Every one of these is asserted by an existing passing test. Changing any of
them will fail the suite. This is not an exhaustive style guide — it's the
literal list of landmines:

- `VerifyCertificate.jsx`'s result `<div role="status">` element's
  `className` must still **contain** the literal strings `text-green-600`
  (valid case) and `text-red-600` (invalid case) —
  `VerifyCertificate.test.jsx` asserts on `.className` directly, not just
  rendered text. You can add more classes alongside these, but do not
  remove or rename these two.
- Exact button/link text a test queries by: `'Generate with Granite'`,
  `'Generating…'` (note the real ellipsis character, not three periods),
  `'Download signed certificate'`. Do not reword these strings. Restyling
  the button around the same text is fine.
- Every `data-testid` in every page component must stay present with the
  same value: `rough-idea`, `brief-output`, `home-pct`, `human-pct`,
  `signed-indicator`, `signing-caveat`, `certificate-file-input`,
  `verify-result`. Do not remove or rename any of them, even if you move
  them to a different element — keep the attribute on an element that still
  wraps/contains the same content the test expects.
- `role="status"` and `role="alert"` attributes must stay on the elements
  that currently have them (`ProvenanceLedger.jsx`'s verify status,
  `VerifyCertificate.jsx`'s result and error, `BriefBuilder.jsx`'s error) —
  tests query by role.
- `App.jsx`'s nav button text must stay exactly `home`, `brief`,
  `provenance`, `verify` (lowercase, matching the `PAGES` object's keys) —
  restyle the buttons freely, don't rename them.
- The heading text `'Meridian Brand Campaign'` (or whatever
  `activeProject.title` resolves to in tests — check
  `client/src/store/projectStore.js`'s default state before assuming) is
  asserted verbatim in `Home.test.jsx`. Don't hardcode different text over
  the dynamic `{activeProject.title}` expression.

## Step 1: Establish a small, consistent visual language

Before touching individual pages, decide on (and use consistently across
all four pages):
- A single accent color for primary actions and status (Tailwind's
  `indigo` is already used for the Generate button — keep it as the
  accent rather than introducing a second competing color).
- Consistent spacing scale (the codebase currently mixes `p-8`, `p-4`,
  `p-2` somewhat arbitrarily — pick a rhythm and apply it uniformly:
  page padding, section spacing, element gaps).
- A real typographic scale for headings vs. body vs. helper/caveat text
  (currently everything is close to default browser sizing except a couple
  of `text-xl font-bold` headings).

## Step 2: Polish the app shell (`App.jsx`)

Turn the current bare sidebar (`<nav className="w-48 border-r p-4 space-y-2">`
with plain text buttons) into a real navigation treatment — background
color, active-page highlighting (the currently selected `page` state is
already tracked, just isn't visually reflected on the nav buttons today),
consistent padding. Keep the exact same `PAGES` object, the exact same
button text values, the exact same conditional rendering logic — this is a
`className` and layout change only.

## Step 3: Polish each page

For each of `Home.jsx`, `BriefBuilder.jsx`, `ProvenanceLedger.jsx`,
`VerifyCertificate.jsx`: improve spacing, visual hierarchy, and consistency
with the language from Step 1. Concretely, things worth doing without
touching any logic or text:
- Give the human-contribution percentage on `Home.jsx` more visual weight
  (it's the headline number of the whole product) — larger text, maybe a
  simple progress-bar-style visual, still driven by the same
  `humanContributionPct` value already in state.
- Give `ProvenanceLedger.jsx`'s verified/tampered status and the signed
  indicator clear, distinct visual treatment (color, icon/symbol) so the
  tamper-demo moment in the video reads clearly at a glance.
- Give `VerifyCertificate.jsx`'s pass/fail result similarly strong visual
  treatment — this is the page that dramatizes "verify it yourself," it
  should look confident, not like an unstyled form.
- Tighten `BriefBuilder.jsx`'s form layout (the textarea and two plain
  `<input>` fields currently have no labels — add visible `<label>`
  elements, purely additive, doesn't change any test since none query by
  label).

## Step 4: Verify after every file, not just at the end

Run `npx vitest run --root client` after each page you touch, not only once
at the end — visual changes that accidentally rename a `data-testid` or
reword an asserted string fail fast and are easy to pinpoint one file at a
time; batching all four before testing makes failures harder to trace back.

## Step 5: Final full verification

Run `npm test` from the repo root — must still be 132/132, zero
regressions. Then, since this is a visual task that text-based test output
can't fully confirm, start the dev servers
(`npm run dev:server` and `npm run dev:client`) and actually look at all
four pages in a real browser yourself before reporting done. Describe in
your final report what you changed visually — don't just say "polished the
UI," name what's different on each page.

## Definition of Done

- Every item in "Do Not Break" is still true — verify each one explicitly,
  don't just run the suite and assume.
- `npx vitest run --root client` and `npm test` from the repo root are both
  100% green, same test counts as before.
- All four pages share a consistent visual language (spacing, color,
  typography) that didn't exist before this task.
- You've actually looked at the running app in a browser and can describe
  what changed, not just that tests still pass.

## Commit

```
git add client/src/App.jsx client/src/index.css client/src/pages/Home.jsx client/src/pages/BriefBuilder.jsx client/src/pages/ProvenanceLedger.jsx client/src/pages/VerifyCertificate.jsx
git commit -m "style(client): visual polish pass across all four pages

Consistent spacing, typography, and color language across the nav shell and
all four pages; stronger visual treatment for the two moments that carry
the product's core claim (provenance verification status, certificate
verifier result). No logic, data flow, or test-asserted text/attributes
changed — cosmetic only.

Built with IBM Bob."
```
