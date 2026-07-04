import { randomUUID } from 'node:crypto';
import { computeEntryHash, walkChain } from './hashChain.js';

export function createProvenanceService(db) {
  const insertStmt = db.prepare(`
    INSERT INTO provenance_events
      (id, project_id, timestamp, actor_type, actor_id, action, component, metadata, prev_hash, entry_hash)
    VALUES
      (@id, @projectId, @timestamp, @actorType, @actorId, @action, @component, @metadata, @prevHash, @entryHash)
  `);

  const headStmt = db.prepare(`
    SELECT entry_hash AS entryHash
    FROM provenance_events
    WHERE project_id = ?
    ORDER BY seq DESC
    LIMIT 1
  `);

  const selectStmt = db.prepare(`
    SELECT id, project_id as projectId, timestamp, actor_type as actorType,
           actor_id as actorId, action, component, metadata,
           prev_hash as prevHash, entry_hash as entryHash
    FROM provenance_events
    WHERE project_id = ?
    ORDER BY seq ASC
  `);

  function addEvent({ projectId, actorType, actorId = null, action, component = null, metadata = {} }) {
    const event = {
      id: randomUUID(),
      projectId,
      timestamp: new Date().toISOString(),
      actorType,
      actorId,
      action,
      component,
      metadata,
    };
    // Read the project's current chain head, then link this event to it.
    // Node is single-threaded and node:sqlite's DatabaseSync is synchronous, so
    // this read-then-insert cannot interleave with another addEvent call in
    // this single-process server. A multi-writer deployment would need a
    // transaction or a serialized writer.
    const head = headStmt.get(projectId);
    const prevHash = head ? head.entryHash : null;
    const entryHash = computeEntryHash(event, prevHash);
    insertStmt.run({ ...event, metadata: JSON.stringify(metadata), prevHash, entryHash });
    return { ...event, prevHash, entryHash };
  }

  function getEvents(projectId) {
    return selectStmt.all(projectId).map((row) => ({
      ...row,
      metadata: row.metadata ? JSON.parse(row.metadata) : {},
    }));
  }

  // Weight of an event for contribution purposes. metadata.contentLength (a
  // server-computed character count — see the brief and provenance routes) is
  // used when present and valid; otherwise the event counts as one flat unit,
  // exactly matching this function's pre-existing (unweighted) behavior.
  function weightOf(event) {
    const w = event.metadata && event.metadata.contentLength;
    return typeof w === 'number' && Number.isFinite(w) && w >= 0 ? w : 1;
  }

  // Pure: percentage of human-authored events in an already-fetched array.
  // Callers that already hold the events (e.g. the GET route) use this to
  // avoid re-reading the ledger.
  function humanContributionPct(events) {
    if (events.length === 0) return 0;
    let humanWeight = 0;
    let totalWeight = 0;
    for (const event of events) {
      const w = weightOf(event);
      totalWeight += w;
      if (event.actorType === 'human') humanWeight += w;
    }
    if (totalWeight === 0) return 0;
    return Math.round((humanWeight / totalWeight) * 100);
  }

  function computeHumanContributionPct(projectId) {
    return humanContributionPct(getEvents(projectId));
  }

  // Re-walk the project's chain and confirm each event both hashes to its
  // stored entry_hash (content integrity) and points at the prior event's
  // stored entry_hash (linkage). The first failure's event id is brokenAt.
  function verifyChain(projectId) {
    return walkChain(getEvents(projectId));
  }

  function chainHead(projectId) {
    const events = getEvents(projectId);
    return events.length ? events[events.length - 1].entryHash : 'EMPTY';
  }

  // Snapshot the project's provenance as a self-contained, offline-verifiable
  // certificate: the full event list, the chain head, and an Ed25519 signature
  // over that head with the signer's public key. Verifiable relative to the
  // embedded public key only; the key-holder's identity is not attested.
  function buildCertificate(projectId, signingService) {
    const events = getEvents(projectId);
    const head = events.length ? events[events.length - 1].entryHash : 'EMPTY';
    return {
      projectId,
      generatedAt: new Date().toISOString(),
      algorithm: 'ed25519',
      events,
      chainHead: head,
      signature: signingService.sign(head),
      publicKey: signingService.publicKeyPem,
      disclaimer:
        'Verifiable relative to the embedded public key only — obtain that key through a trusted ' +
        'channel. This does not attest the key-holder\'s identity, nor prove the signing server was ' +
        'uncompromised at signing time.',
    };
  }

  return { addEvent, getEvents, humanContributionPct, computeHumanContributionPct, verifyChain, chainHead, buildCertificate };
}
