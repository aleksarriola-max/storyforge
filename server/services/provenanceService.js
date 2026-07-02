import { randomUUID } from 'node:crypto';

export function createProvenanceService(db) {
  const insertStmt = db.prepare(`
    INSERT INTO provenance_events (id, project_id, timestamp, actor_type, actor_id, action, component, metadata)
    VALUES (@id, @projectId, @timestamp, @actorType, @actorId, @action, @component, @metadata)
  `);

  const selectStmt = db.prepare(`
    SELECT id, project_id as projectId, timestamp, actor_type as actorType,
           actor_id as actorId, action, component, metadata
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
    insertStmt.run({ ...event, metadata: JSON.stringify(metadata) });
    return event;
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

  return { addEvent, getEvents, humanContributionPct, computeHumanContributionPct };
}
