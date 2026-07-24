import { useState } from 'react';
import { logProvenanceEvent } from '../lib/apiClient.js';
import { IconCheck } from './Icons.jsx';

export default function LogEventForm({ projectId, onLogged }) {
  const [action, setAction] = useState('');
  const [component, setComponent] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(false);
    try {
      await logProvenanceEvent({
        projectId,
        action,
        component: component || undefined,
        content: content || undefined,
      });
      setAction('');
      setComponent('');
      setContent('');
      setSuccess(true);
      onLogged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      data-testid="log-event-form"
      onSubmit={handleSubmit}
      className="bg-gray-900 border border-gray-800 rounded-xl p-5 shadow-xl shadow-black/30 space-y-3"
    >
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-1">Log a human contribution</p>
      <input
        data-testid="log-event-action"
        required
        placeholder="What did you do? (e.g. edit, draft, review)"
        value={action}
        onChange={(e) => setAction(e.target.value)}
        className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-2.5 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 placeholder:text-gray-600"
      />
      <input
        data-testid="log-event-component"
        placeholder="Which part? (optional, e.g. treatment, voiceover)"
        value={component}
        onChange={(e) => setComponent(e.target.value)}
        className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-2.5 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 placeholder:text-gray-600"
      />
      <textarea
        data-testid="log-event-content"
        placeholder="Paste or describe the actual content (optional — determines this event's real weight in the contribution metric)"
        rows={3}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg p-2.5 text-sm resize-none focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 placeholder:text-gray-600"
      />
      <div className="flex items-center gap-3">
        <button
          data-testid="log-event-submit"
          type="submit"
          disabled={submitting || !action}
          className="bg-indigo-600 text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150"
        >
          {submitting ? 'Logging…' : 'Log human event'}
        </button>
        {success && (
          <span data-testid="log-event-success" className="flex items-center gap-1 text-sm text-green-500">
            <IconCheck className="shrink-0" /> Logged
          </span>
        )}
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
    </form>
  );
}
