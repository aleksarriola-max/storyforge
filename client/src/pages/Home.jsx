import { useEffect } from 'react';
import { getProvenance, ensureProject } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

export default function Home() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { humanContributionPct, setProvenance } = useProvenanceStore();

  useEffect(() => {
    // Bootstrap: guarantee the active project exists server-side before any
    // write is attempted (e.g. from Brief Builder). Fire-and-forget, matching
    // the swallowed-catch pattern already used for the provenance fetch below.
    ensureProject({ id: activeProject.id, title: activeProject.title }).catch(() => {});
    getProvenance(activeProject.id)
      .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
      .catch(() => {});
  }, [activeProject.id, activeProject.title, setProvenance]);

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold tracking-tight text-gray-100 mb-1">{activeProject.title}</h1>
      <p className="text-sm text-gray-400 mb-8">Active project</p>

      <div className="bg-gray-900 border border-gray-800 rounded-lg p-6">
        <div className="text-sm font-medium text-gray-400 mb-3">Human Contribution</div>
        <div data-testid="home-pct" className="text-5xl font-extrabold text-indigo-400 mb-4 tracking-tight">
          {humanContributionPct}% Human Contribution
        </div>
        <div className="w-full bg-gray-800 rounded-full h-2">
          <div
            className="bg-indigo-600 h-2 rounded-full transition-all"
            style={{ width: `${humanContributionPct}%` }}
          />
        </div>
        <p className="text-xs text-gray-500 mt-3">
          Computed from the content-weighted provenance ledger
        </p>
      </div>
    </div>
  );
}
