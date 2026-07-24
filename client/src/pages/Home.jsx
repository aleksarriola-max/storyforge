import { useEffect, useState } from 'react';
import { getProvenance, ensureProject } from '../lib/apiClient.js';
import { formatTimestamp } from '../lib/format.js';
import { eventWeight } from '../lib/contribution.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';
import DonutChart from '../components/DonutChart.jsx';
import TrendLine from '../components/TrendLine.jsx';
import Avatar from '../components/Avatar.jsx';

export default function Home() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { events, humanContributionPct, setProvenance } = useProvenanceStore();
  const [createdAt, setCreatedAt] = useState(null);

  useEffect(() => {
    // Bootstrap: guarantee the active project exists server-side before any
    // write is attempted (e.g. from Brief Builder). Also surfaces the real
    // createdAt from the server rather than discarding the response.
    ensureProject({ id: activeProject.id, title: activeProject.title })
      .then(({ project }) => setCreatedAt(project.createdAt))
      .catch(() => {});
    getProvenance(activeProject.id)
      .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
      .catch(() => {});
  }, [activeProject.id, activeProject.title, setProvenance]);

  return (
    <div className="p-10 max-w-4xl mx-auto">
      {/* Page header */}
      <div className="mb-8">
        <p className="text-xs font-semibold text-indigo-400 uppercase tracking-widest mb-2">Active project</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-100">{activeProject.title}</h1>
        {createdAt && (
          <p data-testid="project-created-at" className="text-xs text-gray-600 mt-2">
            Started {formatTimestamp(createdAt)}
          </p>
        )}
      </div>

      {/* Dashboard grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">

        {/* Featured stat card — spans 2 cols */}
        <div className="md:col-span-2 bg-gray-900 border border-gray-800 rounded-xl p-7 shadow-xl shadow-black/30 relative overflow-hidden">
          {/* Glow accent behind the number */}
          <div className="absolute -top-8 -left-8 w-48 h-48 rounded-full bg-indigo-600/10 blur-2xl pointer-events-none" />
          <div className="flex items-center gap-6">
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-3">Human Contribution</p>
              <div data-testid="home-pct" className="text-6xl font-extrabold text-indigo-400 mb-5 tracking-tight leading-none">
                {humanContributionPct}% Human Contribution
              </div>
              <p className="text-xs text-gray-500">Computed from the content-weighted provenance ledger</p>
            </div>
            <div className="shrink-0">
              <DonutChart humanPct={humanContributionPct} />
            </div>
          </div>
        </div>

        {/* Supporting card — AI vs human split at a glance */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl shadow-black/30 flex flex-col justify-between">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-4">AI Contribution</p>
          <div className="text-5xl font-extrabold text-gray-300 tracking-tight leading-none mb-4">
            {100 - humanContributionPct}%
          </div>
          <p className="text-xs text-gray-600">Remaining share attributed to AI-generated content</p>
        </div>

      </div>

      {/* Per-event contribution breakdown — only when real events exist */}
      {events.length > 0 && (() => {
        const totalWeight = events.reduce((sum, e) => sum + eventWeight(e), 0);
        return (
          <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl shadow-black/30" data-testid="contribution-breakdown">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-4">Contribution breakdown</p>

            <div className="flex w-full h-4 rounded-full overflow-hidden bg-gray-800">
              {events.map((e) => {
                const weight = eventWeight(e);
                const pct = (weight / totalWeight) * 100;
                return (
                  <div
                    key={e.id}
                    data-testid="contribution-segment"
                    title={`${e.actorType} — ${e.action} (${e.component ?? 'n/a'})${e.timestamp ? ` · ${formatTimestamp(e.timestamp)}` : ''}`}
                    className={e.actorType === 'human' ? 'bg-indigo-500' : 'bg-gray-500'}
                    style={{ width: `${pct}%` }}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-5 mt-4">
              <span className="flex items-center gap-2 text-xs text-gray-400">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Human
              </span>
              <span className="flex items-center gap-2 text-xs text-gray-400">
                <span className="w-2.5 h-2.5 rounded-full bg-gray-500" /> AI
              </span>
            </div>
            <p className="text-xs text-gray-600 mt-3">
              Each segment is one real event, sized by the same content-weighted
              metric behind the percentage above. Hover a segment for details.
            </p>

            {/* Contributors — real avatars, one per event, in chronological order */}
            <div className="flex items-center gap-2 mt-5 pt-5 border-t border-gray-800">
              <span className="text-xs text-gray-500 uppercase tracking-wide mr-1">Contributors</span>
              {events.map((e) => (
                <Avatar key={e.id} actorType={e.actorType} actorId={e.actorId} size={26} />
              ))}
            </div>
          </div>
        );
      })()}

      {/* Trend over time — cumulative human % across the real event sequence */}
      {events.length > 1 && (
        <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl shadow-black/30">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-4">Human contribution over time</p>
          <TrendLine events={events} width={800} height={100} />
        </div>
      )}
    </div>
  );
}
