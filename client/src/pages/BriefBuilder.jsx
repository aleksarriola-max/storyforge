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
    <div className="p-8">
      <h1 className="text-xl font-bold mb-4">Creative Brief Builder</h1>
      <textarea
        data-testid="rough-idea"
        className="w-full border p-2 mb-2"
        value={roughIdea}
        onChange={(e) => setRoughIdea(e.target.value)}
        placeholder="Describe the project, goal, or prompt"
      />
      <div className="flex gap-2 mb-2">
        <input className="border p-2" value={medium} onChange={(e) => setMedium(e.target.value)} />
        <input className="border p-2" value={client} onChange={(e) => setClient(e.target.value)} />
      </div>
      <button
        onClick={handleGenerate}
        disabled={loading}
        className="bg-indigo-600 text-white px-4 py-2 rounded"
      >
        {loading ? 'Generating…' : 'Generate with Granite'}
      </button>
      {error && (
        <div role="alert" className="text-red-600 mt-2">
          {error}
        </div>
      )}
      {activeProject.brief && (
        <div className="mt-4 border p-4" data-testid="brief-output">
          <h2 className="font-bold">{activeProject.brief.title}</h2>
          <p>{activeProject.brief.audience}</p>
        </div>
      )}
    </div>
  );
}
