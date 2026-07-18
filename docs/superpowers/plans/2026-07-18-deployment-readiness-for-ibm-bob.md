# Task for IBM Bob: Make StoryForge Deployable to a Public URL

## Context

StoryForge currently only runs via local clone: `npm install`, then
`npm run dev:server` and `npm run dev:client` in two terminals. A judge
reviewing a submission has to do that setup themselves before seeing
anything work — real friction when they're triaging many submissions.

**Your job in this task is to make the repository deployment-ready — NOT to
actually create hosting accounts or click "deploy."** You (Bob) don't have
browser/OAuth access to sign up for a hosting platform on the user's behalf,
so the account-creation and deploy-button steps are explicitly the user's to
do afterward, following the runbook you write in Step 5. Don't attempt to
work around this — if a step needs a browser or an account, write it down
for the human, don't try to script around it.

Two real architectural facts you need to work around, both verified by
reading the actual code before this brief was written:

1. **The client hardcodes a relative API base.** `client/src/lib/apiClient.js`
   has `const BASE = '/api';` — every fetch call is a relative path. This
   only works today because `client/vite.config.js` has a *dev-only* proxy
   (`server: { proxy: { '/api': 'http://localhost:3001' } }`) that rewrites
   it during local development. That proxy does not exist in a production
   build. If the client and server end up hosted on different origins (the
   likely outcome — a static host for the Vite client, a Node host for the
   Express server), every API call will silently 404 against the client's
   own host instead of reaching the server.

2. **There's no CORS handling at all** in `server/app.js`. Once the client
   and server are on different origins, the browser will block the
   requests even if the URL is correct, unless the server sends the right
   `Access-Control-Allow-Origin` headers.

There's also a real open question you need to verify empirically, not
assume: **`server/db/db.js` uses Node's built-in `node:sqlite` module**,
which requires a reasonably recent Node version (this repo runs on Node
26 locally). Whatever host you choose for the server must actually
provision a compatible Node version — don't assume the host's default
Node image is new enough. Check this for whichever host you pick in Step 4.

## Files You'll Touch

- Modify: `client/src/lib/apiClient.js`
- Modify: `server/app.js`
- Modify: `server/package.json`
- Create: `server/Dockerfile`
- Create: `DEPLOYMENT.md` (repo root)
- Do NOT touch: any test file, any route/service logic beyond what's
  specified below, any client page component.

## Step 1: Make the client's API base URL configurable

In `client/src/lib/apiClient.js`, change:

```js
const BASE = '/api';
```

to:

```js
// In local dev, Vite's dev-server proxy (see vite.config.js) rewrites this
// relative path to the local server, so the default stays '/api'. In a
// production build, the client and server are typically hosted on
// different origins — set VITE_API_BASE_URL at build time to the deployed
// server's full URL (e.g. https://storyforge-api.onrender.com/api).
const BASE = import.meta.env.VITE_API_BASE_URL || '/api';
```

This changes nothing about local dev (`npm run dev:client` still has no
`VITE_API_BASE_URL` set, so it falls back to `/api` and the existing Vite
proxy still handles it — verify this by running the existing client test
suite and by starting the dev servers and confirming Brief Builder still
works end-to-end against a running local server).

## Step 2: Add CORS handling to the server

This project deliberately has "no new runtime dependency beyond what Node
ships with" as a stated design principle (see the README's tech-stack
bullet) — don't add the `cors` npm package for something this small. Add a
minimal manual middleware in `server/app.js`, right after
`app.use(express.json());`:

```js
// Minimal CORS: no new dependency for something this small. Reads an
// allowlist from ALLOWED_ORIGIN (comma-separated) so a real deployment can
// restrict it to the actual hosted client's origin; defaults to '*' so
// local dev and the existing test suite (which don't set this env var)
// are unaffected.
const allowedOrigins = (process.env.ALLOWED_ORIGIN || '*').split(',').map((o) => o.trim());
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (allowedOrigins.includes('*') || (origin && allowedOrigins.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigins.includes('*') ? '*' : origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
```

Add a test in `server/test/app.test.js` (read the existing file first to
match its style) confirming a request with an `Origin` header gets an
`Access-Control-Allow-Origin` response header back, and that the default
(no `ALLOWED_ORIGIN` env var set) allows any origin — matching current
behavior so nothing regresses.

## Step 3: Pin the server's Node version

In `server/package.json`, add an `engines` field so any host that respects
it (most do) provisions a compatible Node version:

```json
"engines": {
  "node": ">=22.5.0"
}
```

Then create `server/Dockerfile` — the most portable option, since it
guarantees the exact Node version regardless of a host's default image:

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
ENV PORT=3001
EXPOSE 3001
CMD ["node", "index.js"]
```

Verify this actually builds and runs locally before moving on:
`docker build -t storyforge-server . && docker run -p 3001:3001 storyforge-server`
from `server/`, then `curl http://localhost:3001/api/health`. If Docker
isn't available in your environment, note that in your final report instead
of skipping verification silently — don't claim this works without having
run it.

## Step 4: Pick and verify real hosting targets

Recommend (don't just assume — confirm each still has a genuine free tier
as of today, since these change):
- **Server:** Render (supports "Deploy from Dockerfile" directly, which
  sidesteps the Node-version-compatibility question entirely since the
  Dockerfile pins it).
- **Client:** Vercel or Netlify (either handles a static Vite build with a
  build-time env var for `VITE_API_BASE_URL` — pick whichever you can find
  clearer current docs for).

Also verify and explicitly document (don't guess): whether your chosen
server host's free tier has a persistent or ephemeral filesystem. This
matters because `server/db/db.js` defaults to a file-backed SQLite DB
(`DATABASE_URL=./storyforge.db`) — if the filesystem resets on every
restart/redeploy, that's fine for a demo (a fresh empty DB on cold start is
honest, not broken) but it must be documented plainly in `DEPLOYMENT.md`,
not discovered as a surprise later.

## Step 5: Write DEPLOYMENT.md

Create `DEPLOYMENT.md` at the repo root with an exact, numbered runbook the
user can follow themselves, covering (fill in with whatever you verified in
Step 4, don't invent steps you haven't confirmed against the actual current
dashboard/docs of each host):

1. Server: create a Render account, connect this GitHub repo, set the root
   directory to `server/`, choose "Deploy from Dockerfile," set the
   `WATSONX_API_KEY` / `WATSONX_PROJECT_ID` / `WATSONX_URL` /
   `WATSONX_MODEL_ID` env vars in Render's dashboard (never write real key
   values into this file or any committed file — the user pastes them
   directly into Render's UI from their own `server/.env`), set
   `ALLOWED_ORIGIN` once the client's URL is known (Step 2 below refers to
   this — note the circular dependency: deploy the server first with
   `ALLOWED_ORIGIN=*` temporarily, deploy the client, then come back and
   tighten `ALLOWED_ORIGIN` to the real client URL and redeploy).
2. Client: create a Vercel/Netlify account, connect the same repo, set the
   root directory to `client/`, set `VITE_API_BASE_URL` to the server's
   real deployed URL + `/api`, deploy.
3. Note plainly: the demo database resets on every server restart/redeploy
   (if that's what you verified in Step 4) — this is expected, not a bug.
4. A short "smoke test after deploying" checklist: hit the client's real
   URL, generate a brief, check the provenance ledger, download a
   certificate, upload it to `/verify` — confirm the whole flow works
   against the real hosted URLs, not just locally.

## Step 6: Verify

Run `npm test` from the repo root — must still be 132/132 (or higher if you
added the CORS test from Step 2), zero regressions. Confirm
`client/src/lib/apiClient.js`'s change doesn't break any client test (none
of them set `VITE_API_BASE_URL`, so they all exercise the `'/api'`
fallback — same as before).

## Definition of Done

- `apiClient.js`'s API base is configurable via `VITE_API_BASE_URL`,
  defaulting to the exact previous behavior when unset.
- Server sends CORS headers, configurable via `ALLOWED_ORIGIN`, defaulting
  to permissive (`*`) so nothing existing breaks.
- `server/package.json` has an `engines.node` constraint; `server/Dockerfile`
  exists and was actually built/run locally (or you've explicitly noted in
  your report that Docker wasn't available to verify).
- `DEPLOYMENT.md` exists with a concrete, host-specific runbook — not
  generic advice — that you've grounded in what you actually verified about
  each host's current free tier and filesystem persistence.
- `npm test` from the repo root is fully green.
- Your final report states plainly: this task prepares the repo; it does
  NOT mean StoryForge is live at a public URL yet. That step is the user's,
  following `DEPLOYMENT.md`.

## Commit

```
git add client/src/lib/apiClient.js server/app.js server/package.json server/Dockerfile server/test/app.test.js DEPLOYMENT.md
git commit -m "feat: make StoryForge deployable to a public URL

Adds a configurable VITE_API_BASE_URL (client falls back to the existing
relative '/api' path when unset, so local dev is unaffected), minimal
manual CORS handling (no new dependency, ALLOWED_ORIGIN env var, defaults
to permissive), a Dockerfile pinning a node:sqlite-compatible Node version,
and a DEPLOYMENT.md runbook for hosting the client and server separately.
This prepares the repo for deployment; it does not deploy it — the account
creation and deploy steps in DEPLOYMENT.md are manual.

Built with IBM Bob."
```
