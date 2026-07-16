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
    <div className="p-8">
      <h1 className="text-xl font-bold">{activeProject.title}</h1>
      <div data-testid="home-pct">{humanContributionPct}% Human Contribution</div>
    </div>
  );
}
