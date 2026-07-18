import { describe, it, expect } from 'vitest';
import { createDb } from '../db/db.js';

describe('createDb', () => {
  it('creates provenance_events and projects tables', () => {
    const db = createDb(':memory:');
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
      .all()
      .map((r) => r.name);
    expect(tables).toContain('provenance_events');
    expect(tables).toContain('projects');
  });

  it('allows inserting and reading a provenance event row', () => {
    const db = createDb(':memory:');
    db.prepare(
      `INSERT INTO projects (id) VALUES (?)`
    ).run('proj-1');
    db.prepare(
      `INSERT INTO provenance_events (id, project_id, timestamp, actor_type, action, entry_hash)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run('evt-1', 'proj-1', new Date().toISOString(), 'human', 'create', 'deadbeef');
    const row = db.prepare('SELECT * FROM provenance_events WHERE id = ?').get('evt-1');
    expect(row.project_id).toBe('proj-1');
  });
});