import { describe, it, expect } from 'vitest';
import { canonicalize, computeEntryHash, walkChain } from '../services/hashChain.js';

const baseEvent = {
  id: 'evt-1',
  projectId: 'p1',
  timestamp: '2026-07-01T00:00:00.000Z',
  actorType: 'ai',
  actorId: 'ibm/granite-13b-instruct-v2',
  action: 'generate',
  component: 'brief',
  metadata: { model: 'x', tokens: 10 },
};

describe('canonicalize', () => {
  it('is deterministic regardless of metadata key insertion order', () => {
    const a = canonicalize({ ...baseEvent, metadata: { model: 'x', tokens: 10 } });
    const b = canonicalize({ ...baseEvent, metadata: { tokens: 10, model: 'x' } });
    expect(a).toBe(b);
  });

  it('treats null actorId/component and absent metadata as fixed sentinels', () => {
    const a = canonicalize({
      id: 'e', projectId: 'p', timestamp: 't', actorType: 'human',
      actorId: null, action: 'edit', component: null, metadata: {},
    });
    const b = canonicalize({
      id: 'e', projectId: 'p', timestamp: 't', actorType: 'human', action: 'edit',
    });
    expect(a).toBe(b);
  });
});

describe('computeEntryHash', () => {
  it('returns a 64-char lowercase hex string', () => {
    expect(computeEntryHash(baseEvent, null)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is stable for the same event and prevHash', () => {
    expect(computeEntryHash(baseEvent, 'abc')).toBe(computeEntryHash(baseEvent, 'abc'));
  });

  it('changes when any hashed field changes', () => {
    const h = computeEntryHash(baseEvent, null);
    expect(computeEntryHash({ ...baseEvent, actorType: 'human' }, null)).not.toBe(h);
    expect(computeEntryHash({ ...baseEvent, metadata: { model: 'y' } }, null)).not.toBe(h);
  });

  it('changes when prevHash changes (chain linkage)', () => {
    expect(computeEntryHash(baseEvent, null)).not.toBe(computeEntryHash(baseEvent, 'prev'));
  });
});

describe('walkChain', () => {
  // Build a valid 2-event chain the way the service does, to feed walkChain.
  function chainOf(...partials) {
    const events = [];
    let prevHash = null;
    for (const p of partials) {
      const event = {
        id: p.id, projectId: 'p', timestamp: 't', actorType: p.actorType,
        actorId: null, action: p.action, component: null, metadata: {}, prevHash,
      };
      event.entryHash = computeEntryHash(event, prevHash);
      events.push(event);
      prevHash = event.entryHash;
    }
    return events;
  }

  it('returns valid for an intact chain', () => {
    const events = chainOf({ id: 'a', actorType: 'human', action: 'x' }, { id: 'b', actorType: 'ai', action: 'y' });
    expect(walkChain(events)).toEqual({ valid: true, length: 2, brokenAt: null });
  });

  it('returns valid for an empty array', () => {
    expect(walkChain([])).toEqual({ valid: true, length: 0, brokenAt: null });
  });

  it('flags an event whose content no longer matches its stored hash', () => {
    const events = chainOf({ id: 'a', actorType: 'human', action: 'x' }, { id: 'b', actorType: 'ai', action: 'y' });
    events[0].action = 'TAMPERED';
    expect(walkChain(events)).toEqual({ valid: false, length: 2, brokenAt: 'a' });
  });

  it('flags a broken link', () => {
    const events = chainOf({ id: 'a', actorType: 'human', action: 'x' }, { id: 'b', actorType: 'ai', action: 'y' });
    events[1].prevHash = 'wrong';
    expect(walkChain(events)).toEqual({ valid: false, length: 2, brokenAt: 'b' });
  });
});
