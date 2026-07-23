# StoryForge

**An indie filmmaker who can't prove what they actually wrote can now hand a
festival a tamper-proof record that does — built with IBM watsonx.ai.**

**🔗 Live demo: [storyforge-client-smoky.vercel.app](https://storyforge-client-smoky.vercel.app)**
(client on Vercel, API on Render — the free-tier server spins down after
15 minutes of inactivity, so the first request may take ~30–50s to wake it
up; everything after that is instant)

---

## The Problem

You just spent eight months making your documentary. A festival's submission
form asks: *"Was any part of this made with AI assistance? If so, please
document it."* You used AI to draft some copy, an early treatment, a few
alternate cuts of the voiceover. You don't actually remember which parts.
There's no record. You have no answer — and increasingly, "no answer" is
itself the disqualifying one.

This isn't a hypothetical: 64% of creative professionals have been asked by a
client or distributor whether a deliverable contains AI-generated content,
but only 11% had documentation to prove what a human actually contributed
(Adobe Creative AI Survey, 2024). The U.S. Copyright Office already requires
applicants to identify the human-authored portions of AI-assisted work to
qualify for protection — there is currently no tool that generates this
documentation automatically, so creators either skip it, guess, or lose the
deal.

## The Solution

StoryForge is a creative production tool for solo filmmakers and podcasters
that keeps an automatic, cryptographically verifiable record of who wrote
what — human or AI — as the work happens, with no extra effort from the
creator. Every time IBM watsonx.ai Granite generates a draft, and every time
you edit it, StoryForge logs the event. Those events are chained together
with SHA-256 hashes so any tampering after the fact is detectable, signed
with an Ed25519 keypair so the record can be verified offline by a festival
or distributor without trusting StoryForge's server, and every write is
authenticated so no one — including a StoryForge user — can forge a "human"
contribution they didn't make.

The result: instead of "I don't have documentation," the answer becomes
*"here's a signed file — verify it yourself."*

## How IBM Bob Was Used

- **IBM Bob built two feature cycles on top of the initial vertical slice.**
  Claude Code (Anthropic) built that initial slice — architecture,
  implementation, and testing across five spec-driven cycles (hash-chained
  provenance ledger, Ed25519 signing + offline-verifiable certificates,
  authenticated writes, a real content-weighted contribution metric, and
  referential integrity between projects and their events), each with its
  own design doc, TDD implementation, and independent code review before
  merge — see `docs/superpowers/plans/` and `docs/superpowers/specs/` for
  the full, unedited build history. From that point forward, every feature
  and hardening pass routed through IBM Bob, working directly against this
  repository:
  - **DB-level referential integrity** (commit `865a59a`) — a real
    `FOREIGN KEY (project_id) REFERENCES projects(id)` constraint with
    `PRAGMA foreign_keys = ON`, on top of the existing application-level
    check, closing a gap an earlier design doc had explicitly deferred.
    Full brief at
    `docs/superpowers/plans/2026-07-16-fk-constraint-hardening-for-ibm-bob.md`.
  - **A standalone, browser-only certificate verifier** (commit `92c6761`) —
    a new `/verify` page (`client/src/pages/VerifyCertificate.jsx`) that
    checks a downloaded certificate's hash chain and Ed25519 signature
    entirely via the browser's native Web Crypto API: zero network calls,
    zero server trust required. This is what makes "verify it yourself" a
    literal, checkable claim rather than a slogan — confirmed working
    end-to-end against a certificate the server actually signed for a real
    project, not synthetic test fixtures. Full brief at
    `docs/superpowers/plans/2026-07-16-offline-certificate-verifier-for-ibm-bob.md`.

  We're naming the split plainly rather than overstating either tool's role.

## Tech Stack

- **IBM watsonx.ai (Granite)** is the real AI engine, not a demo mock.
  `server/services/watsonxService.js` calls the live watsonx.ai API
  (IAM token exchange + Granite chat completion) when credentials are
  configured, generating structured creative briefs from a rough idea. A
  deterministic mock is kept as an explicit fallback — for CI, for anyone
  cloning the repo without credentials, and so a live-API hiccup during a
  demo doesn't take down the whole app. Both paths return the identical data
  shape; nothing downstream knows or cares which one ran.
- **Node.js/Express + `node:sqlite`** (server), **React + Vite + Zustand**
  (client), **Vitest/Supertest** for testing. No database migration
  framework, no ORM, no new runtime dependency beyond what Node ships with —
  every design decision in this stack is documented with alternatives
  considered in `docs/superpowers/specs/`.

## Real-World Impact

- **Who has this problem:** 64% of creative professionals have been asked to
  prove AI involvement in their work; only 11% could document it (Adobe
  Creative AI Survey, 2024). Independent filmmakers and podcasters — who
  self-produce, self-submit to festivals and distributors, and have no legal
  or production-office backstop — carry this risk with the least support.
- **What changes:** producing AI-disclosure documentation currently takes
  2–4 hours of manual reconstruction (checking drafts, chat logs, memory) or
  simply doesn't happen. StoryForge's export is automatic and instant —
  under 10 minutes including review, because the record was being built the
  whole time, not assembled after the fact.
- **Before/after:** *Before* — "I think I used AI for the opening treatment
  but I'm not sure I can prove it." *After* — a downloaded, signed JSON
  certificate a festival can independently verify offline, showing exactly
  which events were human and which were AI, hash-chained so tampering is
  detectable and signed so the record can't be forged after export.

## How to Run It

The fastest path is the [live demo](https://storyforge-client-smoky.vercel.app)
linked at the top of this README — no setup required. To run it locally
instead:

```bash
npm install
npm run dev:server   # http://localhost:3001
npm run dev:client   # http://localhost:5173 (proxies /api to the server)
```

Open http://localhost:5173, go to **Brief Builder**, enter a rough idea, and
click "Generate with Granite." With `server/.env` configured (copy
`server/.env.example` and add your IBM watsonx.ai `WATSONX_API_KEY` /
`WATSONX_PROJECT_ID` / `WATSONX_URL`), this is a real call to IBM Granite —
without it, a deterministic mock keeps the demo working. Then open
**Provenance Ledger** to see the event that call logged, watch the ledger
verify itself (hash chain + signature), and download the signed certificate.
**Home** shows the live, content-weighted human-contribution percentage
computed from those events — not a hardcoded demo number.

```bash
npm test   # 132 tests, server + client, all offline/deterministic
```

## Project Structure

```
storyforge/
├── server/                # Express API — provenance, auth, signing, projects
├── client/                # React frontend (Vite)
└── docs/superpowers/
    ├── specs/             # Design docs: problem, alternatives considered, tradeoffs
    └── plans/              # TDD implementation plans, task-by-task
```

Every feature in this repo has a paired spec (`docs/superpowers/specs/`) and
implementation plan (`docs/superpowers/plans/`) documenting what was built,
why, what alternatives were rejected and why, and what was deliberately
deferred. This is the full, unedited build history — nothing here was
written after the fact for the submission.

## License

MIT.
