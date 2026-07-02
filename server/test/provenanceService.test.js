import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from '../db/db.js';
import { createProvenanceService } from '../services/provenanceService.js';

describe('provenanceService', () => {
  let db, service;

  beforeEach(() => {
    db = createDb(':memory:');
    service = createProvenanceService(db);
  });

  it('addEvent stores and returns an event with generated id and timestamp', () => {
    const event = service.addEvent({ projectId: 'p1', actorType: 'human', action: 'create' });
    expect(event.id).toBeTypeOf('string');
    expect(event.projectId).toBe('p1');
    expect(event.timestamp).toBeTypeOf('string');
  });

  it('getEvents returns events for a project in insertion order', () => {
    service.addEvent({ projectId: 'p1', actorType: 'human', action: 'first' });
    service.addEvent({ projectId: 'p1', actorType: 'ai', action: 'second' });
    const events = service.getEvents('p1');
    expect(events.map((e) => e.action)).toEqual(['first', 'second']);
  });

  it('computeHumanContributionPct returns 0 when there are no events', () => {
    expect(service.computeHumanContributionPct('empty-project')).toBe(0);
  });

  it('computeHumanContributionPct computes the percentage of human events', () => {
    service.addEvent({ projectId: 'p2', actorType: 'human', action: 'a' });
    service.addEvent({ projectId: 'p2', actorType: 'human', action: 'b' });
    service.addEvent({ projectId: 'p2', actorType: 'ai', action: 'c' });
    service.addEvent({ projectId: 'p2', actorType: 'ai', action: 'd' });
    expect(service.computeHumanContributionPct('p2')).toBe(50);
  });

  it('humanContributionPct computes the percentage from a given events array', () => {
    const pct = service.humanContributionPct([
      { actorType: 'human' },
      { actorType: 'human' },
      { actorType: 'ai' },
      { actorType: 'system' },
    ]);
    expect(pct).toBe(50);
  });

  it('humanContributionPct returns 0 for an empty array', () => {
    expect(service.humanContributionPct([])).toBe(0);
  });

  it('chains events: first event has null prevHash, next links to it', () => {
    const first = service.addEvent({ projectId: 'chain', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'chain', actorType: 'ai', action: 'b' });
    expect(first.prevHash).toBe(null);
    expect(first.entryHash).toMatch(/^[0-9a-f]{64}$/);
    expect(second.prevHash).toBe(first.entryHash);
  });

  it('getEvents returns the stored prevHash/entryHash for each event', () => {
    const first = service.addEvent({ projectId: 'chain2', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'chain2', actorType: 'ai', action: 'b' });
    const [g1, g2] = service.getEvents('chain2');
    expect(g1.entryHash).toBe(first.entryHash);
    expect(g2.prevHash).toBe(first.entryHash);
    expect(g2.entryHash).toBe(second.entryHash);
  });

  it('starts an independent chain per project', () => {
    service.addEvent({ projectId: 'proj-a', actorType: 'human', action: 'a' });
    const bFirst = service.addEvent({ projectId: 'proj-b', actorType: 'human', action: 'a' });
    expect(bFirst.prevHash).toBe(null);
  });

  it('round-trips metadata as a parsed object', () => {
    const event = service.addEvent({
      projectId: 'p3',
      actorType: 'ai',
      action: 'generate',
      metadata: { model: 'x', tokens: 10 },
    });
    expect(event.metadata).toEqual({ model: 'x', tokens: 10 });
    const [stored] = service.getEvents('p3');
    expect(stored.metadata).toEqual({ model: 'x', tokens: 10 });
  });
});
