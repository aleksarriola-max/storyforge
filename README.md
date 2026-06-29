# StoryForge

Creative production operating system — real full-stack vertical slice.

## Quick start

```bash
npm install
npm run dev:server   # http://localhost:3001
npm run dev:client    # http://localhost:5173 (proxies /api to the server)
```

Open http://localhost:5173, go to **brief**, enter a rough idea, and click
"Generate with Granite" (currently a mocked `watsonxService` — see
`server/services/watsonxService.js`). Then open **provenance** to see the
real event the generation call logged, and **home** to see the live human
contribution percentage computed from those events.

## Tests

```bash
npm test
```

## Architecture notes

- `server/services/watsonxService.js` is mocked. Swapping in real IBM
  watsonx.ai credentials means replacing this one file's implementation
  while keeping its `generateBrief(roughIdea, context)` signature —
  no caller changes needed.
- This repo is a real (non-mocked-UI) vertical slice of a larger target
  architecture (full Granite Guardian/Perplexity/C2PA integration,
  LangChain pipeline orchestration, ChromaDB team memory, etc.) that was
  designed in an earlier planning session but whose design docs
  (`ARCHITECTURE.md`, `INTEGRATIONS.md`, `ARCHITECTURE_DECISIONS.md`, and
  others) have not been copied into this repo yet — ask if you want them
  added.
