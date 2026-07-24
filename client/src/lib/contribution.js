// Real per-event weight, matching the server's own weighting logic
// (server/services/provenanceService.js): metadata.contentLength when it's
// a valid finite number >= 0, else a default weight of 1.
export function eventWeight(event) {
  const len = event.metadata?.contentLength;
  return typeof len === 'number' && Number.isFinite(len) && len >= 0 ? len : 1;
}
