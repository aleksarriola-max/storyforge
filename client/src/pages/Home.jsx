import { useEffect } from 'react';
import { getProvenance } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

export default function Home() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { humanContributionPct, setProvenance } = useProvenanceStore();

  useEffect(() => {
    getProvenance(activeProject.id)
      .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
      .catch(() => {});
  }, [activeProject.id, setProvenance]);

  return (
    <div className="p-8">
      <h1 className="text-xl font-bold">{activeProject.title}</h1>
      <div data-testid="home-pct">{humanContributionPct}% Human Contribution</div>
    </div>
  );
}
