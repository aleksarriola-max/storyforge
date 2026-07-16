# StoryForge — 3-Minute Submission Video Script

**Format:** July AI Builders Challenge, max 3:00, public link required.
**Structure:** matches the official 4-beat pattern (problem → demo → tech →
impact). Every timestamp is a target, not a hard cut — trim the tech-stack
beat first if you're running long; never cut the problem open or the
tamper-flip demo, those are the two moments that differentiate this
submission.

---

## 0:00–0:30 — The Problem

**Visual:** You, to camera, or a simple screen (a blank editor/finished
timeline works). No slides.

**Say (verbatim or close to it):**

> "You just spent eight months making your documentary. A festival's
> submission form asks: 'Was any part of this made with AI? Please
> document it.'
>
> You used AI to draft some copy, an early treatment, a few alternate
> voiceover cuts. You genuinely don't remember which parts anymore.
> There's no record.
>
> Sixty-four percent of creative professionals have been asked this exact
> question. Eleven percent could actually answer it."

**Beat:** land on "eleven percent" — pause half a second before continuing.

---

## 0:30–1:30 — Live Demo

**Visual:** screen recording, StoryForge running in the browser.

**Say + do, in order:**

1. *(0:30–0:45)* "This is StoryForge. I type a rough idea —" *(open Brief
   Builder, type something short and real, e.g. "A short documentary about
   a home-studio musician")* "— and generate."
   *(Click Generate. This is a REAL IBM watsonx.ai Granite call — pre-warm
   it once before recording so you know the latency, or cut the dead air in
   editing. Say while it loads:)* "That's a real call to IBM Granite, not a
   canned response."

2. *(0:45–1:00)* Brief appears. *(Point at it briefly, don't read it aloud
   — just gesture.)* "Every field here — I didn't write it, IBM Granite
   did. StoryForge just logged that."

3. *(1:00–1:15)* Switch to **Provenance Ledger**. "Here's the record it
   kept. Human events, AI events, each one hash-chained to the one before
   it." *(Point at the ✓ Ledger verified badge and the 🔏 Signed
   indicator.)* "Verified. Signed."

4. *(1:15–1:30)* Click **Download signed certificate**. "That's the file
   I hand the festival. They don't have to trust me — they can verify it
   themselves, offline, with nothing but the file."

---

## 1:30–2:30 — Tech Stack (and the one moment that proves the claim)

**Say + do:**

1. *(1:30–1:50)* "Under the hood: IBM watsonx.ai Granite generates. Every
   event — human or AI — gets hash-chained with SHA-256, so an edit to any
   past event breaks the chain. It's signed with Ed25519, so the record
   can't be forged after export. And every write requires an authenticated
   user — nobody, not even a StoryForge user, can fake a 'human'
   contribution."

2. *(1:50–2:15) — THE PROOF, not a claim:* "Watch what happens if someone
   tampers with the record." *(Cut to a terminal or a prepared second
   window. Run a raw SQL UPDATE directly against the database — this is
   deliberately outside the app, simulating someone with DB access editing
   history.)* "I just edited a past event directly in the database — the
   way someone forging a record actually would." *(Switch back to the
   Provenance Ledger, refresh.)* "The badge flips. ✗ Tampering detected —
   right down to which event."

3. *(2:15–2:30)* "IBM Bob built the next layer of this — enforcing that
   same integrity as a real database constraint, not just an application
   check."

---

## 2:30–3:00 — Real-World Impact

**Say:**

> "Sixty-four percent of creators face this question. Right now, proving
> the answer takes two to four hours of manual reconstruction — or it just
> doesn't happen, and the deal falls through.
>
> With StoryForge, it's automatic, because the record was being built the
> whole time. Under ten minutes, start to signed file.
>
> Not 'trust me.' Verify it yourself."

**End on the certificate/verified badge on screen, not a slide.**

---

## Recording Checklist

- [ ] Pre-warm one real Granite call before recording so you know actual
      latency (avoid dead air, or plan to cut it in editing).
- [ ] Have a second terminal/window ready with this pre-typed (don't type
      it live during recording, just hit enter) — run it from `server/`
      after generating at least one brief, using the SAME project id you
      used in the live demo, then refresh the Provenance Ledger page. This
      exact command is verified working (no `sqlite3` CLI needed — it uses
      the same built-in `node:sqlite` module the app itself uses):

  ```bash
  node -e "
  const { createRequire } = require('node:module');
  const req = createRequire(process.cwd() + '/x.js');
  const { DatabaseSync } = req('node:sqlite');
  const db = new DatabaseSync('./storyforge.db');
  db.prepare(\"UPDATE provenance_events SET action='HACKED' WHERE project_id=?\").run('YOUR-PROJECT-ID-HERE');
  db.close();
  console.log('tampered');
  "
  ```
- [ ] Confirm the tamper demo actually flips the badge BEFORE recording —
      run it once as a dry run.
- [ ] Have the signed certificate download already working end-to-end in a
      dry run — a broken demo kills an otherwise strong submission.
- [ ] Time yourself against a stopwatch at least once before the real
      take — 3:00 is a hard cap, not a target to aim near.
- [ ] Public video link, not a private/unlisted-with-restricted-access one
      — confirm anyone with the link can actually play it.
