# StoryForge — Deployment Runbook

This document is a concrete, step-by-step guide for deploying StoryForge to
public URLs so it can be reviewed without a local clone. It is written for
the specific free-tier hosts verified below; don't substitute different hosts
without re-checking the Node-version and filesystem-persistence notes.

---

## What this task does — and what it does NOT do

Running through the steps in this file will result in a live, publicly
accessible StoryForge. **This repository does not deploy itself** — account
creation, connecting a GitHub repo, and clicking "Deploy" are manual steps
you perform in each host's web dashboard. Bob prepared the code; the
account/OAuth steps are yours.

---

## Architecture

- **Server** (Express + node:sqlite): hosted on **Render**, deployed via
  Dockerfile (pins Node 22, which satisfies `node:sqlite`'s `>=22.5.0`
  requirement).
- **Client** (React + Vite, static build): hosted on **Netlify**. The
  `VITE_API_BASE_URL` build-time env var points it at the Render server.

Both have genuine free tiers as of July 2026 (verified against their current
pricing pages). Render's free tier spins down after 15 minutes of inactivity
— first request after a cold start takes ~30 seconds. This is expected on a
free tier.

---

## Important: SQLite filesystem persistence on Render free tier

Render's free tier uses an **ephemeral filesystem** — it resets on every
deploy and on every cold-start spin-down/spin-up cycle. This means
`storyforge.db` does not persist between restarts.

**This is expected behaviour for a demo, not a bug.** Each cold start gives
you a fresh, empty database. For a judging session: start the server, run
through the full flow (create a project → generate a brief → check the
ledger → download a certificate → verify it on `/verify`), and you'll have
a clean, complete demo. Nothing carries over from a previous session, which
is actually useful — you always start from a known state.

If you need persistent data across restarts you would need Render's paid
persistent disk add-on, or swap SQLite for a hosted database (Supabase,
PlanetScale, etc.). That's out of scope for this submission.

---

## Step 1 — Deploy the server to Render

> **Do this first.** The client needs the server's public URL before it can
> be built.

1. Go to [render.com](https://render.com) and create a free account (GitHub
   OAuth is the fastest path).
2. From the Render dashboard, click **New → Web Service**.
3. Connect your GitHub account and select the `storyforge` repository.
4. In the service configuration:
   - **Root Directory:** `server`
   - **Runtime:** Docker *(Render detects `server/Dockerfile` automatically
     when you set the root directory)*
   - **Instance Type:** Free
5. Under **Environment Variables**, add the following (paste your real values
     from `server/.env` — never commit them):
   - `WATSONX_API_KEY` — your IBM Cloud IAM API key
   - `WATSONX_PROJECT_ID` — your watsonx.ai project ID
   - `WATSONX_URL` — e.g. `https://us-south.ml.cloud.ibm.com`
   - `WATSONX_MODEL_ID` — e.g. `ibm/granite-13b-instruct-v2`
   - `ALLOWED_ORIGIN` — set to `*` for now (you'll tighten this after the
     client is deployed in Step 2)
   - `NODE_ENV` — `production`
6. Click **Create Web Service**. Render builds the Docker image and deploys.
   Wait for the status to show **Live**.
7. Note the public URL Render assigns — it will look like
   `https://storyforge-server-xxxx.onrender.com`. You need this for Step 2.
8. Smoke-test the server directly:
   ```
   curl https://storyforge-server-xxxx.onrender.com/api/health
   ```
   Expected response: `{"status":"ok"}`

> **Note on Docker build verification:** The `server/Dockerfile` was written
> and reviewed against the codebase but **was not built locally** — Docker
> is not installed in Bob's environment on this machine. Render's build
> pipeline will be the first real build. If the Render build fails, the most
> likely causes are: (a) a missing file in `COPY . .` (check `.dockerignore`
> if one exists), or (b) a `node_modules` conflict — the `npm install
> --omit=dev` step in the Dockerfile installs fresh, so pre-existing
> `node_modules` in the repo are not used.

---

## Step 2 — Deploy the client to Netlify

1. Go to [netlify.com](https://netlify.com) and create a free account
   (GitHub OAuth).
2. From the Netlify dashboard, click **Add new site → Import an existing
   project** and select the `storyforge` GitHub repository.
3. In the build configuration:
   - **Base directory:** `client`
   - **Build command:** `npm run build`
   - **Publish directory:** `client/dist`
4. Under **Environment variables**, add:
   - `VITE_API_BASE_URL` — the Render server URL from Step 1 **plus `/api`**,
     e.g. `https://storyforge-server-xxxx.onrender.com/api`
5. Click **Deploy site**. Netlify builds the Vite bundle and publishes it.
   Note the public URL (e.g. `https://storyforge-yyyy.netlify.app`).

---

## Step 3 — Tighten CORS (optional but recommended)

Now that you have the client's real URL, go back to Render:

1. Open your Web Service → **Environment** tab.
2. Change `ALLOWED_ORIGIN` from `*` to the Netlify URL, e.g.:
   `https://storyforge-yyyy.netlify.app`
3. Click **Save Changes** — Render redeploys automatically.

This prevents other origins from making cross-origin requests to your server.
Skip this if you want to keep it open during judging.

---

## Step 4 — Smoke test the full deployed flow

Run through this checklist against the live URLs, not locally:

- [ ] Open the Netlify client URL in a browser
- [ ] Navigate to **Brief Builder**, enter a rough idea, click
      **Generate with Granite** — confirm a brief appears
- [ ] Navigate to **Provenance Ledger** — confirm the generation event is
      logged, the chain is verified, and **Signed** appears
- [ ] Click **Download signed certificate** — a `.json` file downloads
- [ ] Navigate to **Verify** — upload the downloaded `.json` file — confirm
      **Certificate verified — chain intact and signature valid** appears
- [ ] Navigate to **Home** — confirm the human-contribution percentage
      updates (it should be 0% after one AI-only generation)

If any step fails, check the Render logs (dashboard → **Logs** tab) for
server errors, and the browser console for client-side errors.

---

## Environment variable reference

| Variable | Where set | Purpose |
|---|---|---|
| `WATSONX_API_KEY` | Render | IBM Cloud IAM key for Granite calls |
| `WATSONX_PROJECT_ID` | Render | watsonx.ai project ID |
| `WATSONX_URL` | Render | watsonx.ai regional endpoint |
| `WATSONX_MODEL_ID` | Render | Granite model ID |
| `ALLOWED_ORIGIN` | Render | CORS allowlist (use `*` during setup, tighten after) |
| `NODE_ENV` | Render | Set to `production` |
| `VITE_API_BASE_URL` | Netlify | Full server URL + `/api` for the client build |

Local development needs none of these set — the Vite proxy and `server/.env`
handle everything locally, exactly as before this change.
