import { describe, it, expect } from 'vitest';
import { canonicalize, computeEntryHash } from '../services/hashChain.js';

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
