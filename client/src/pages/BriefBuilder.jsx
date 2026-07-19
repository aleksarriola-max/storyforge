import { useState } from 'react';
import { generateBrief } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';

export default function BriefBuilder() {
  const [roughIdea, setRoughIdea] = useState('');
  const [medium, setMedium] = useState('Brand Campaign');
  const [client, setClient] = useState('Meridian Outdoor Co.');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const activeProject = useProjectStore((s) => s.activeProject);
  const setBrief = useProjectStore((s) => s.setBrief);

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const { brief } = await generateBrief({ projectId: activeProject.id, roughIdea, medium, client });
      setBrief(brief);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Creative Brief Builder</h1>
      <p className="text-sm text-gray-500 mb-8">Generate a structured brief from a rough idea using IBM Granite</p>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="rough-idea">
            Rough idea
          </label>
          <textarea
            id="rough-idea"
            data-testid="rough-idea"
            className="w-full border border-gray-300 rounded p-3 text-sm focus:outline-none focus:border-indigo-400 resize-none"
            rows={4}
            value={roughIdea}
            onChange={(e) => setRoughIdea(e.target.value)}
            placeholder="Describe the project, goal, or prompt"
          />
        </div>

        <div className="flex gap-4">
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="medium">
              Medium
            </label>
            <input
              id="medium"
              className="w-full border border-gray-300 rounded p-3 text-sm focus:outline-none focus:border-indigo-400"
              value={medium}
              onChange={(e) => setMedium(e.target.value)}
            />
          </div>
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="client-name">
              Client
            </label>
            <input
              id="client-name"
              className="w-full border border-gray-300 rounded p-3 text-sm focus:outline-none focus:border-indigo-400"
              value={client}
              onChange={(e) => setClient(e.target.value)}
            />
          </div>
        </div>

        <button
          onClick={handleGenerate}
          disabled={loading}
          className="bg-indigo-600 text-white px-5 py-2.5 rounded text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
        >
          {loading ? 'Generating…' : 'Generate with Granite'}
        </button>

        {error && (
          <div role="alert" className="text-red-600 text-sm mt-2">
            {error}
          </div>
        )}
      </div>

      {activeProject.brief && (
        <div className="mt-8 bg-white border border-gray-200 rounded-lg p-5" data-testid="brief-output">
          <h2 className="font-semibold text-gray-900 mb-2">{activeProject.brief.title}</h2>
          <p className="text-sm text-gray-600">{activeProject.brief.audience}</p>
        </div>
      )}
    </div>
  );
}
