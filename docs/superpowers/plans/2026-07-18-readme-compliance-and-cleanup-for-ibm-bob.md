# Task for IBM Bob: README Compliance Heading + Cleanup of Your Own Last Commit

## Context

Two small, unrelated things bundled into one quick task.

**1. The challenge rules require the README to include "How IBM Bob was
used."** StoryForge's README currently has that content, but under the
heading `## IBM Bob & Tech Stack` — the literal required phrase never
appears as its own heading. A judge scanning submissions for compliance
might not immediately find it. This is a documentation-accuracy fix, not a
rewrite — the content is accurate and current (it already describes all
three real Bob-driven commits), it just needs restructuring so the required
phrase is unmissable.

**2. Your own previous commit in this repo (`537b837`,
"fix(server): don't discard a successfully generated brief on a
provenance-write failure") introduced two small inconsistencies with the
rest of this codebase's style**, worth cleaning up:
- It replaced em-dashes (`—`) with double-hyphens (`--`) in two comments in
  `server/routes/brief.js`. Every other comment in this codebase (check
  `server/services/hashChain.js`, `server/services/authService.js`, the
  README, etc.) consistently uses real em-dashes.
- It dropped the trailing newline at the end of both `server/routes/brief.js`
  and `server/test/brief.route.test.js`.

Neither is a functional bug — purely style consistency.

## Files You'll Touch

- Modify: `README.md`
- Modify: `server/routes/brief.js`
- Modify: `server/test/brief.route.test.js`
- Do NOT touch: any other file. Do not change any logic in `brief.js` —
  this task is comments and a trailing newline only, nothing behavioral.

## Step 1: Restructure the README's Bob section

Read the current `## IBM Bob & Tech Stack` section in full first — it has
three bullets: IBM watsonx.ai (Granite), IBM Bob's two shipped cycles, and
the tech stack list. Split it into two headings so "How IBM Bob was used"
appears verbatim as its own heading, without deleting or shortening any
existing content:

```markdown
## How IBM Bob Was Used

[move the existing "IBM Bob built two feature cycles..." bullet here,
 content unchanged]

## Tech Stack

[move the existing "IBM watsonx.ai (Granite)..." bullet and the
 "Node.js/Express + node:sqlite..." bullet here, content unchanged]
```

Keep every sentence, every commit hash reference, every file path reference
exactly as currently written — this is a structural move, not a rewrite.
Skim the rest of the README afterward to confirm no other section
cross-references "IBM Bob & Tech Stack" by name (e.g. a table of contents
or an internal link) that would now be stale.

## Step 2: Clean up your own last commit's style artifacts

In `server/routes/brief.js`, restore the two em-dashes that were changed to
`--`:

```js
// upstream problem, not a malformed client request -- surface it as 502 so
```
becomes
```js
// upstream problem, not a malformed client request — surface it as 502 so
```

and

```js
// Generation already happened -- a real, paid-for watsonx.ai call in
```
becomes
```js
// Generation already happened — a real, paid-for watsonx.ai call in
```

Add back the trailing newline at the end of both `server/routes/brief.js`
and `server/test/brief.route.test.js` (most editors do this automatically on
save — just confirm with `git diff` that both files end in a newline after
your edit, e.g. `tail -c 1 server/routes/brief.js | xxd` should show `0a`,
not nothing).

## Step 3: Verify

Run `npx vitest run --root server` — must still be 100/100, since nothing
behavioral changed in `brief.js`. Then `npm test` from the repo root — full
132/132 (client suite is untouched by this task, confirm it's unaffected).

## Definition of Done

- README has a heading that literally reads "How IBM Bob Was Used" — check
  with `grep -i "how ibm bob was used" README.md`.
- No content was deleted or reworded in the README move — only restructured.
- `server/routes/brief.js`'s two comments use real em-dashes again, matching
  the rest of the codebase.
- Both files Bob's last commit touched end in a trailing newline.
- `npm test` from the repo root — 132/132, zero regressions (this task
  changes zero application logic).

## Commit

```
git add README.md server/routes/brief.js server/test/brief.route.test.js
git commit -m "docs: split out a literal 'How IBM Bob Was Used' heading; restore em-dash/newline style from the previous commit

The challenge rules require the README to include 'How IBM Bob was used' —
that content existed under a differently-worded heading; split into its own
section so the literal required phrase is unmissable. Also restores the
em-dashes and trailing newlines that the previous commit (537b837)
incidentally changed, matching the rest of this codebase's comment style.
No behavioral change.

Built with IBM Bob."
```
