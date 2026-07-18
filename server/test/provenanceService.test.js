import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from '../db/db.js';
import { createProvenanceService } from '../services/provenanceService.js';
import { createProjectsService } from '../services/projectsService.js';
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';
import { verifyCertificate } from '../services/verifyCertificate.js';

describe('provenanceService', () => {
  let db, service, projects;

  beforeEach(() => {
    db = createDb(':memory:');
    service = createProvenanceService(db);
    projects = createProjectsService(db);
  });

  it('addEvent stores and returns an event with generated id and timestamp', () => {
    projects.ensureProject({ id: 'p1' });
    const event = service.addEvent({ projectId: 'p1', actorType: 'human', action: 'create' });
    expect(event.id).toBeTypeOf('string');
    expect(event.projectId).toBe('p1');
    expect(event.timestamp).toBeTypeOf('string');
  });

  it('getEvents returns events for a project in insertion order', () => {
    projects.ensureProject({ id: 'p1' });
    service.addEvent({ projectId: 'p1', actorType: 'human', action: 'first' });
    service.addEvent({ projectId: 'p1', actorType: 'ai', action: 'second' });
    const events = service.getEvents('p1');
    expect(events.map((e) => e.action)).toEqual(['first', 'second']);
  });

  it('computeHumanContributionPct returns 0 when there are no events', () => {
    expect(service.computeHumanContributionPct('empty-project')).toBe(0);
  });

  it('computeHumanContributionPct computes the percentage of human events', () => {
    projects.ensureProject({ id: 'p2' });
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

  it('humanContributionPct weights events by metadata.contentLength when present', () => {
    const pct = service.humanContributionPct([
      { actorType: 'human', metadata: { contentLength: 10 } },
      { actorType: 'ai', metadata: { contentLength: 90 } },
    ]);
    expect(pct).toBe(10);
  });

  it('humanContributionPct falls back to weight 1 for an invalid contentLength', () => {
    const pct = service.humanContributionPct([
      { actorType: 'human', metadata: { contentLength: -5 } }, // invalid: negative
      { actorType: 'ai', metadata: { contentLength: 'lots' } }, // invalid: not a number
    ]);
    // Both invalid -- both fall back to weight 1 -- 50/50
    expect(pct).toBe(50);
  });

  it('humanContributionPct returns 0 (not NaN) when every event reports contentLength 0', () => {
    const pct = service.humanContributionPct([
      { actorType: 'human', metadata: { contentLength: 0 } },
      { actorType: 'ai', metadata: { contentLength: 0 } },
    ]);
    expect(pct).toBe(0);
  });

  it('chains events: first event has null prevHash, next links to it', () => {
    projects.ensureProject({ id: 'chain' });
    const first = service.addEvent({ projectId: 'chain', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'chain', actorType: 'ai', action: 'b' });
    expect(first.prevHash).toBe(null);
    expect(first.entryHash).toMatch(/^[0-9a-f]{64}$/);
    expect(second.prevHash).toBe(first.entryHash);
  });

  it('getEvents returns the stored prevHash/entryHash for each event', () => {
    projects.ensureProject({ id: 'chain2' });
    const first = service.addEvent({ projectId: 'chain2', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'chain2', actorType: 'ai', action: 'b' });
    const [g1, g2] = service.getEvents('chain2');
    expect(g1.entryHash).toBe(first.entryHash);
    expect(g2.prevHash).toBe(first.entryHash);
    expect(g2.entryHash).toBe(second.entryHash);
  });

  it('starts an independent chain per project', () => {
    projects.ensureProject({ id: 'proj-a' });
    projects.ensureProject({ id: 'proj-b' });
    service.addEvent({ projectId: 'proj-a', actorType: 'human', action: 'a' });
    const bFirst = service.addEvent({ projectId: 'proj-b', actorType: 'human', action: 'a' });
    expect(bFirst.prevHash).toBe(null);
  });

  it('verifyChain returns valid for an untampered chain', () => {
    projects.ensureProject({ id: 'ok' });
    service.addEvent({ projectId: 'ok', actorType: 'human', action: 'a' });
    service.addEvent({ projectId: 'ok', actorType: 'ai', action: 'b' });
    expect(service.verifyChain('ok')).toEqual({ valid: true, length: 2, brokenAt: null });
  });

  it('verifyChain treats an empty project as valid', () => {
    expect(service.verifyChain('none')).toEqual({ valid: true, length: 0, brokenAt: null });
  });

  it('verifyChain detects a mutated event', () => {
    projects.ensureProject({ id: 'mut' });
    const target = service.addEvent({ projectId: 'mut', actorType: 'human', action: 'a' });
    service.addEvent({ projectId: 'mut', actorType: 'ai', action: 'b' });
    // Tamper directly in the DB: flip actor_type to another allowed value.
    db.prepare("UPDATE provenance_events SET actor_type = 'ai' WHERE id = ?").run(target.id);
    const result = service.verifyChain('mut');
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe(target.id);
  });

  it('verifyChain detects a deleted event via broken linkage', () => {
    projects.ensureProject({ id: 'del' });
    service.addEvent({ projectId: 'del', actorType: 'human', action: 'a' });
    const mid = service.addEvent({ projectId: 'del', actorType: 'ai', action: 'b' });
    const last = service.addEvent({ projectId: 'del', actorType: 'human', action: 'c' });
    db.prepare('DELETE FROM provenance_events WHERE id = ?').run(mid.id);
    const result = service.verifyChain('del');
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe(last.id);
  });

  it('verifyChain detects reordered events via broken linkage', () => {
    projects.ensureProject({ id: 'reorder' });
    const first = service.addEvent({ projectId: 'reorder', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'reorder', actorType: 'ai', action: 'b' });
    // Swap the two events' seq so getEvents (ordered by seq) returns them
    // reversed. The now-first row's prevHash no longer matches the expected
    // genesis (null), so linkage fails. seq is the PK, so park one row at an
    // unused value first to avoid a transient UNIQUE collision.
    const seqs = db
      .prepare('SELECT id, seq FROM provenance_events WHERE project_id = ? ORDER BY seq ASC')
      .all('reorder');
    const setSeq = db.prepare('UPDATE provenance_events SET seq = ? WHERE id = ?');
    setSeq.run(-1, first.id);
    setSeq.run(seqs[0].seq, second.id);
    setSeq.run(seqs[1].seq, first.id);
    const result = service.verifyChain('reorder');
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBeTypeOf('string');
  });

  it('round-trips metadata as a parsed object', () => {
    projects.ensureProject({ id: 'p3' });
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

  it('chainHead returns the last entryHash, or EMPTY for no events', () => {
    expect(service.chainHead('nothing')).toBe('EMPTY');
    projects.ensureProject({ id: 'h' });
    const first = service.addEvent({ projectId: 'h', actorType: 'human', action: 'a' });
    const second = service.addEvent({ projectId: 'h', actorType: 'ai', action: 'b' });
    expect(service.chainHead('h')).toBe(second.entryHash);
    expect(service.chainHead('h')).not.toBe(first.entryHash);
  });

  it('buildCertificate produces a certificate verifyCertificate accepts', () => {
    const signing = createSigningService(loadOrCreateKeyPair());
    projects.ensureProject({ id: 'cert' });
    service.addEvent({ projectId: 'cert', actorType: 'human', action: 'a' });
    service.addEvent({ projectId: 'cert', actorType: 'ai', action: 'b' });
    const cert = service.buildCertificate('cert', signing);
    expect(cert.algorithm).toBe('ed25519');
    expect(cert.events).toHaveLength(2);
    expect(cert.chainHead).toBe(cert.events[1].entryHash);
    expect(cert.disclaimer).toMatch(/identity/i);
    expect(verifyCertificate(cert)).toEqual({
      valid: true, chainValid: true, signatureValid: true, brokenAt: null,
    });
  });
});
