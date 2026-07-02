import { createHash } from 'node:crypto';

// Recursively key-sorted JSON so a logically-identical object always
// serializes to the same string regardless of property insertion order.
function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(stableStringify).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

// Deterministic serialization of an event's hashed content. Field order is
// fixed; nullable/absent fields collapse to a fixed sentinel so presence and
// absence are unambiguous. This exact string must be produced identically on
// write and on verify.
export function canonicalize(event) {
  return [
    event.id,
    event.projectId,
    event.timestamp,
    event.actorType,
    event.actorId ?? '',
    event.action,
    event.component ?? '',
    stableStringify(event.metadata ?? {}),
  ].join('\n');
}

// SHA-256 over the previous hash + this event's canonical content. This makes
// the ledger tamper-EVIDENT: any edit to a stored row changes its recomputed
// hash and breaks every downstream link. It is NOT tamper-PROOF — an actor who
// can rewrite the whole chain could re-derive valid hashes; defending against
// that needs signing the chain head (a separate, deferred cycle).
export function computeEntryHash(event, prevHash) {
  const input = (prevHash ?? '') + '\n' + canonicalize(event);
  return createHash('sha256').update(input).digest('hex');
}

// Walk an ordered event array, checking each event both hashes to its stored
// entryHash (content integrity) and links to the prior event's entryHash
// (chain linkage). Pure: shared by provenanceService.verifyChain (server) and
// verifyCertificate (offline third-party). Returns the first failing event id.
export function walkChain(events) {
  let expectedPrev = null;
  for (const event of events) {
    if (event.prevHash !== expectedPrev) {
      return { valid: false, length: events.length, brokenAt: event.id };
    }
    if (computeEntryHash(event, event.prevHash) !== event.entryHash) {
      return { valid: false, length: events.length, brokenAt: event.id };
    }
    expectedPrev = event.entryHash;
  }
  return { valid: true, length: events.length, brokenAt: null };
}
