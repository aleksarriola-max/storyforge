import { randomUUID } from 'node:crypto';
import { computeEntryHash } from './hashChain.js';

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

  // Pure: percentage of human-authored events in an already-fetched array.
  // Callers that already hold the events (e.g. the GET route) use this to
  // avoid re-reading the ledger.
  function humanContributionPct(events) {
    if (events.length === 0) return 0;
    const humanCount = events.filter((e) => e.actorType === 'human').length;
    return Math.round((humanCount / events.length) * 100);
  }

  function computeHumanContributionPct(projectId) {
    return humanContributionPct(getEvents(projectId));
  }

  // Re-walk the project's chain and confirm each event both hashes to its
  // stored entry_hash (content integrity) and points at the prior event's
  // stored entry_hash (linkage). The first failure's event id is brokenAt.
  function verifyChain(projectId) {
    const events = getEvents(projectId);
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

  return { addEvent, getEvents, humanContributionPct, computeHumanContributionPct, verifyChain };
}
