import { useEffect, useState } from 'react';
import { generateBrief, getProvenance } from '../lib/apiClient.js';
import { formatTimestamp } from '../lib/format.js';
import { useProjectStore } from '../store/projectStore.js';
import { IconWarning, IconCheck } from '../components/Icons.jsx';
import Avatar from '../components/Avatar.jsx';

export default function BriefBuilder() {
  const [roughIdea, setRoughIdea] = useState('');
  const [medium, setMedium] = useState('Brand Campaign');
  const [client, setClient] = useState('Meridian Outdoor Co.');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);
  const activeProject = useProjectStore((s) => s.activeProject);
  const setBrief = useProjectStore((s) => s.setBrief);

  function refreshHistory() {
    getProvenance(activeProject.id)
      .then(({ events }) => {
        setHistory(events.filter((e) => e.actorType === 'ai' && e.component === 'brief'));
      })
      .catch(() => {});
  }

  // Real generation history -- past AI brief-generation events already
  // logged to the ledger, not a fabricated list.
  useEffect(() => {
    refreshHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProject.id]);

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const { brief } = await generateBrief({ projectId: activeProject.id, roughIdea, medium, client });
      setBrief(brief);
      refreshHistory();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-10 max-w-4xl mx-auto">
      {/* Page header */}
      <div className="mb-8">
        <p className="text-xs font-semibold text-indigo-400 uppercase tracking-widest mb-2">IBM Granite</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-100">Creative Brief Builder</h1>
        <p className="text-sm text-gray-400 mt-2">Generate a structured brief from a rough idea using IBM Granite</p>
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-xl p-7 shadow-xl shadow-black/30 space-y-5">
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2" htmlFor="rough-idea">
            Rough idea
          </label>
          <textarea
            id="rough-idea"
            data-testid="rough-idea"
            className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-3 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 resize-none placeholder:text-gray-600 transition-all duration-150"
            rows={4}
            value={roughIdea}
            onChange={(e) => setRoughIdea(e.target.value)}
            placeholder="Describe the project, goal, or prompt"
          />
        </div>

        <div className="flex gap-4">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2" htmlFor="medium">
              Medium
            </label>
            <input
              id="medium"
              className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-3 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 transition-all duration-150"
              value={medium}
              onChange={(e) => setMedium(e.target.value)}
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2" htmlFor="client-name">
              Client
            </label>
            <input
              id="client-name"
              className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-3 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 transition-all duration-150"
              value={client}
              onChange={(e) => setClient(e.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={handleGenerate}
            disabled={loading}
            className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-indigo-500 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-150 shadow-lg shadow-indigo-900/40"
          >
            {loading ? 'Generating…' : 'Generate with Granite'}
          </button>
        </div>

        {error && (
          <div role="alert" className="text-red-600 text-sm bg-red-950 border border-red-800 rounded-lg p-3">
            {error}
          </div>
        )}
      </div>

      {activeProject.brief && (
        <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl shadow-black/30" data-testid="brief-output">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-3">Generated brief</p>
          <h2 className="text-lg font-bold text-gray-100 mb-2">{activeProject.brief.title}</h2>
          <p className="text-sm text-gray-300 leading-relaxed mb-4">{activeProject.brief.audience}</p>

          <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
            {activeProject.brief.medium && (
              <div><span className="text-xs text-gray-500 uppercase tracking-wide block mb-1">Medium</span>{activeProject.brief.medium}</div>
            )}
            {activeProject.brief.tone && (
              <div><span className="text-xs text-gray-500 uppercase tracking-wide block mb-1">Tone</span>{activeProject.brief.tone}</div>
            )}
            {activeProject.brief.emotionalTarget && (
              <div className="col-span-2"><span className="text-xs text-gray-500 uppercase tracking-wide block mb-1">Emotional target</span>{activeProject.brief.emotionalTarget}</div>
            )}
          </div>

          {Array.isArray(activeProject.brief.deliverables) && activeProject.brief.deliverables.length > 0 && (
            <div className="mb-4">
              <span className="text-xs text-gray-500 uppercase tracking-wide block mb-2">Deliverables</span>
              <ul className="text-sm text-gray-300 space-y-1.5">
                {activeProject.brief.deliverables.map((d, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <IconCheck className="text-indigo-400 mt-0.5 shrink-0" />
                    {d}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {Array.isArray(activeProject.brief.constraints) && activeProject.brief.constraints.length > 0 && (
            <div className="mb-4">
              <span className="text-xs text-gray-500 uppercase tracking-wide block mb-2">Constraints</span>
              <ul className="text-sm text-gray-300 space-y-1 list-disc list-inside">
                {activeProject.brief.constraints.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
            </div>
          )}

          {activeProject.brief.originality_notes && (
            <p className="text-sm text-gray-400 italic mb-4">{activeProject.brief.originality_notes}</p>
          )}

          {Array.isArray(activeProject.brief.risk_flags) && activeProject.brief.risk_flags.length > 0 && (
            <div className="mb-4 bg-amber-950/40 border border-amber-800 rounded-lg p-3" data-testid="brief-risk-flags">
              <span className="text-xs font-semibold text-amber-400 uppercase tracking-wide block mb-1">Risk flags</span>
              <ul className="text-sm text-amber-300 space-y-1.5">
                {activeProject.brief.risk_flags.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <IconWarning className="mt-0.5 shrink-0" />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activeProject.brief._meta && (
            <div data-testid="brief-meta" className="pt-3 border-t border-gray-800 text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
              {activeProject.brief._meta.model && <span>Model: {activeProject.brief._meta.model}</span>}
              {typeof activeProject.brief._meta.temperature === 'number' && <span>Temp: {activeProject.brief._meta.temperature}</span>}
              {typeof activeProject.brief._meta.tokens === 'number' && <span>{activeProject.brief._meta.tokens} tokens</span>}
              {activeProject.brief._meta.mocked && (
                <span className="flex items-center gap-1.5 text-amber-500">
                  <IconWarning className="shrink-0" /> Mocked response — no live watsonx.ai credentials configured
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Real generation history -- past AI brief events already in the ledger */}
      {history.length > 0 && (
        <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl shadow-black/30" data-testid="brief-history">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-4">Generation history</p>
          <ul className="space-y-2">
            {history.map((e) => (
              <li key={e.id} data-testid="brief-history-item" className="flex items-center gap-3 text-sm">
                <Avatar actorType="ai" actorId={e.actorId} size={26} />
                <span className="text-gray-300">Generated with {e.actorId ?? 'IBM Granite'}</span>
                {typeof e.metadata?.tokens === 'number' && (
                  <span className="text-gray-600">· {e.metadata.tokens} tokens</span>
                )}
                {e.timestamp && (
                  <span className="ml-auto text-xs text-gray-600">{formatTimestamp(e.timestamp)}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
