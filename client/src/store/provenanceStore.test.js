import { describe, it, expect } from 'vitest';
import { useProvenanceStore } from './provenanceStore.js';

describe('useProvenanceStore', () => {
  it('starts with empty events and 0 pct', () => {
    expect(useProvenanceStore.getState().events).toEqual([]);
    expect(useProvenanceStore.getState().humanContributionPct).toBe(0);
  });

  it('setProvenance updates events and pct', () => {
    useProvenanceStore.getState().setProvenance([{ id: 'e1' }], 72);
    expect(useProvenanceStore.getState().events).toEqual([{ id: 'e1' }]);
    expect(useProvenanceStore.getState().humanContributionPct).toBe(72);
  });
});
