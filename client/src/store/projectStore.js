import { create } from 'zustand';

export const useProjectStore = create((set) => ({
  activeProject: { id: 'meridian-2025-001', title: 'Meridian Brand Campaign', brief: null },
  setBrief: (brief) => set((state) => ({ activeProject: { ...state.activeProject, brief } })),
}));
