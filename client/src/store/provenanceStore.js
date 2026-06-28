import { create } from 'zustand';

export const useProvenanceStore = create((set) => ({
  events: [],
  humanContributionPct: 0,
  setProvenance: (events, humanContributionPct) => set({ events, humanContributionPct }),
}));
