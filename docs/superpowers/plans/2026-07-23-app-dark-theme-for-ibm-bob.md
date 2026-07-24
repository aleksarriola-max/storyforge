# Task for IBM Bob: Redesign the App to Match the Landing Page's Sophistication — Not Just Its Colors

## Context

`client/src/pages/Landing.jsx` (already shipped — see
`docs/superpowers/plans/2026-07-23-landing-page-for-ibm-bob.md`) established
a real visual identity for StoryForge: dark background, bold oversized
typography, indigo accent with glow effects, deliberate spacing. It reads
as a confident, professional product page.

The problem: clicking "Try the Live Demo" drops the visitor into the old
app design, and the gap isn't just "light vs. dark." Looking at real
screenshots of the current app, there are several concrete, specific
problems — this is not a vague "make it nicer" ask, fix each of these:

1. **Every page is a narrow card stranded in the top-left corner of a huge
   empty viewport.** On any reasonably wide screen, roughly 80% of the page
   is blank space to the right of a `max-w-2xl` column. This is the single
   most visible "unfinished" signal — a real product either centers its
   content, uses the width deliberately (a dashboard grid, wider cards), or
   commits to a narrow reading column that's actually centered, not left-
   stuck against a sidebar with a void beside it.
2. **Flat typography with no real hierarchy.** Headings, labels, and body
   text are all close to the same visual weight. The landing page
   distinguishes eyebrow text (small, uppercase, tracked, muted) from
   massive bold headlines from body copy — the app has none of that
   gradation.
3. **No depth or texture.** The landing page uses subtle shadow-glows
   (`shadow-lg shadow-indigo-900/40` on its primary button) and a solid
   dark background; nothing in the app has any elevation, glow, or texture
   cues at all — cards just sit flat with a thin border.
4. **No micro-interactions beyond basic color hover states.** Buttons and
   nav items change color on hover but don't feel alive — no lift, no
   transition beyond color.

Fix all four, not just the color palette. This is still a **visual-only
task** — no data flow, API calls, or test-asserted text/attributes change,
only how it looks and how the layout is composed.

## Files You'll Touch

- Modify: `client/src/App.jsx` (the nav shell / `main` wrapper only — do
  NOT touch the `Landing` import or the `view === 'landing'` branch, which
  is already correct and already shipped)
- Modify: `client/src/pages/Home.jsx`
- Modify: `client/src/pages/BriefBuilder.jsx`
- Modify: `client/src/pages/ProvenanceLedger.jsx`
- Modify: `client/src/pages/VerifyCertificate.jsx`
- Do NOT touch: `client/src/pages/Landing.jsx` (already correct, don't
  re-touch it as part of this task), any test file, any file under
  `client/src/lib/` or `client/src/store/`, any server file, and do NOT add
  any new npm dependency (no icon library, no animation library) — Tailwind
  utilities and plain CSS transitions are enough for everything here.

## Do Not Break — read this before touching anything

Every one of these is asserted by a passing test. Bigger visual ambition is
not an excuse to loosen any of them:

- `VerifyCertificate.jsx`'s result `<div role="status">` element's
  `className` must still **literally contain the substring** `text-green-600`
  (valid case) and `text-red-600` (invalid case) — `VerifyCertificate.test.jsx`
  checks `.className.toContain(...)` directly. Add more classes around
  these for glow/background treatment if you want, but these two exact
  class names must remain present verbatim.
- Exact button/link text: `'Generate with Granite'`, `'Generating…'` (real
  ellipsis character), `'Download signed certificate'`. Restyle freely,
  don't reword.
- Every `data-testid` stays present with its exact value: `rough-idea`,
  `brief-output`, `home-pct`, `human-pct`, `signed-indicator`,
  `signing-caveat`, `certificate-file-input`, `verify-result`.
- `role="status"` and `role="alert"` stay on the same elements they're on
  today.
- `App.jsx`'s nav button text stays exactly `home`, `brief`, `provenance`,
  `verify` (lowercase, matching the `PAGES` object's keys) — you can add an
  icon *alongside* the text, but the text itself must remain queryable
  exactly as-is.
- The literal text `"StoryForge"` must still appear somewhere in the app
  shell — `App.test.jsx` asserts on it.
- Dynamic text like `{activeProject.title}` (renders as "Meridian Brand
  Campaign" in tests) must stay a live expression, not hardcoded text.

## Step 1: Fix the layout composition problem first — this matters more than color

Before touching any color, fix the empty-space problem. For each page,
choose one of these deliberately (don't default to the current "narrow
card, everything else blank" pattern):

- **Centered, wider reading column**: increase from `max-w-2xl` to
  something like `max-w-4xl`, and center it (`mx-auto`) instead of leaving
  it flush against the nav with empty space only on the right. A centered
  column with balanced margins reads as intentional; an off-center one
  reads as unfinished.
- **Or a real dashboard composition** (better fit for `Home.jsx`
  especially): use the reclaimed width for a grid — e.g., the human-
  contribution stat as one large featured card alongside smaller
  supporting cards (event count, last activity), instead of a single small
  card floating alone.

Pick per-page whichever fits best, but every page must use its available
width deliberately — no page should end this task looking like a small
card adrift in a mostly-empty viewport.

## Step 2: Establish the dark visual language — color, depth, and texture together

Match `Landing.jsx`'s palette, and extend its depth/texture treatment
(don't stop at flat color swaps):

- Page background: `bg-gray-950`. Consider a very subtle texture or
  gradient rather than a flat fill — e.g. a faint radial gradient
  (`bg-[radial-gradient(...)]` with a low-opacity indigo glow near the top)
  echoing the landing page's mood, applied once at the app-shell level so
  it doesn't need repeating per page.
- Card/surface background: `bg-gray-900` with `border-gray-800`, plus a
  subtle shadow for real elevation (e.g. `shadow-xl shadow-black/20`) —
  cards should feel like they're sitting slightly above the background,
  not just outlined.
- Primary actions and key stats get the landing page's glow treatment:
  `shadow-lg shadow-indigo-900/40` on primary buttons, an indigo glow or
  highlight behind the headline stat on `Home.jsx`.
- Body text: `text-gray-100` primary, `text-gray-400` secondary/muted —
  and actually use the gradation. Labels above form fields, captions under
  stats, and helper text (like the signing caveat) should visibly read as
  a different, quieter tier than headings and primary content, the same
  way the landing page's eyebrow badge is visibly quieter than its headline.
- Headings: bold, tight tracking, genuinely larger than they are today —
  match the weight of the landing page's "Real output from the live
  deployment" section heading, not the current smaller page titles.

## Step 3: Add real micro-interactions

Every interactive element (buttons, nav items, the file-upload control)
should have a transition beyond a flat color swap — a subtle
`transition-all` with a slight `hover:scale-[1.01]` or a brightness/shadow
change on hover, matching the kind of polish the landing page's button
already has (`hover:bg-indigo-500` plus its glow shadow). Keep it subtle —
this is a professional tool, not a marketing page; restraint matters here
more than on the landing page itself.

## Step 4: Update each page with all of the above together

- `Home.jsx`: this is the flagship number of the whole product — give it a
  genuinely featured treatment (large, glowing, possibly its own visually
  distinct hero-like card), not a small stat buried in a narrow column.
- `BriefBuilder.jsx`: dark inputs with real focus states (a visible indigo
  ring or border glow on focus, not just a color change), labels using the
  quieter text tier from Step 2.
- `ProvenanceLedger.jsx`: the verified/tampered status banner needs a real
  dark-mode treatment with some visual weight (not just `bg-green-950` flat
  fill — consider a subtle colored glow/border treatment consistent with
  Step 2's elevation language). Event-list cards should feel like a
  cohesive list (consistent spacing, maybe subtle dividers or alternating
  emphasis), not a bare `<ul>` of near-identical boxes.
- `VerifyCertificate.jsx`: the result banner is the payoff moment of this
  whole page — give it the same weight treatment as the Provenance
  Ledger's status banner, keeping the required `text-green-600`/
  `text-red-600` classes intact underneath whatever background/glow you add.

## Step 5: Verify after every file

Run `npx vitest run --root client` after each page you touch, not only at
the end — layout and class changes are exactly what can accidentally catch
a `data-testid` or a test-asserted class substring in a broad edit. Catch
regressions one file at a time.

## Step 6: Full verification, including a real browser check at real widths

Run `npm test` from the repo root — must stay at 135/135 (or higher), zero
regressions, server suite untouched.

Then start the dev servers and actually look at the result **at a
realistic desktop width (1440px+)**, not just a narrow browser window —
the empty-space problem this task exists to fix is only visible at real
widths. Click through landing → "Try the Live Demo" → all four pages.
Confirm: no page has a small card adrift in mostly-empty space, the
typography hierarchy is visibly graded (not flat), cards have real
elevation/glow, and interactive elements respond with more than a flat
color change. Describe in your final report specifically what changed on
each page — not just "added dark theme."

## Definition of Done

- No page has the "narrow card stranded in empty space" layout — each page
  uses its available width deliberately (wider centered column or a real
  grid composition).
- Typography hierarchy is visibly graded: eyebrow/label text, headings,
  body, and captions all read as distinct tiers.
- Cards have real elevation (shadow) and the primary action/key stat per
  page has the landing page's glow treatment.
- Interactive elements have a transition beyond flat color swap.
- Every item in "Do Not Break" verified true — especially the exact
  `text-green-600` / `text-red-600` substrings on `VerifyCertificate.jsx`.
- `npx vitest run --root client` and `npm test` from the repo root are both
  100% green, same-or-higher test count.
- Your final report describes concrete per-page changes from an actual
  wide-viewport browser check, not just "matched the dark theme."

## Commit

```
git add client/src/App.jsx client/src/pages/Home.jsx client/src/pages/BriefBuilder.jsx client/src/pages/ProvenanceLedger.jsx client/src/pages/VerifyCertificate.jsx
git commit -m "style(client): redesign the app to match the landing page's sophistication, not just its colors

The landing page established a confident visual identity; the app itself
had a deeper problem than just being light-themed -- every page was a
narrow card stranded in a mostly-empty viewport, flat typography with no
hierarchy, and no depth/texture cues. Fixes the layout composition (wider
centered columns or real grid layouts, no more empty-space pages), adds a
graded typography hierarchy, real card elevation/glow matching the landing
page's treatment, and subtle micro-interactions on every interactive
element. Cosmetic only -- no data flow, API calls, or test-asserted
text/attributes changed.

Built with IBM Bob."
```
