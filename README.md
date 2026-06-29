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
- See `ARCHITECTURE.md`, `INTEGRATIONS.md`, and `ARCHITECTURE_DECISIONS.md`
  for the full target architecture this slice is built toward.
