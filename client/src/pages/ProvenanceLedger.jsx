import { useEffect, useState } from 'react';
import { getProvenance, verifyProvenance, getCertificate } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

export default function ProvenanceLedger() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { events, humanContributionPct, setProvenance } = useProvenanceStore();
  const [error, setError] = useState(null);
  const [verification, setVerification] = useState(null);

  useEffect(() => {
    getProvenance(activeProject.id)
      .then(({ events, humanContributionPct }) => setProvenance(events, humanContributionPct))
      .catch((err) => setError(err.message));
    // Integrity is a separate concern from loading the events; a verify failure
    // must not blank the ledger, so it has its own swallowed catch.
    verifyProvenance(activeProject.id)
      .then(setVerification)
      .catch(() => {});
  }, [activeProject.id, setProvenance]);

  async function handleDownloadCertificate() {
    try {
      const cert = await getCertificate(activeProject.id);
      const blob = new Blob([JSON.stringify(cert, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `storyforge-certificate-${activeProject.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold tracking-tight text-gray-100 mb-1">Provenance Ledger</h1>
      <p className="text-sm text-gray-400 mb-6">Tamper-evident record of every AI and human contribution</p>

      {error && <div role="alert" className="text-red-600 text-sm mb-4">{error}</div>}

      {verification && (
        <div className={`rounded-lg border p-4 mb-6 flex items-start gap-3 ${
          verification.valid ? 'bg-green-950 border-green-800' : 'bg-red-950 border-red-800'
        }`}>
          <div className="flex-1">
            <div
              role="status"
              className={`font-bold text-sm ${verification.valid ? 'text-green-600' : 'text-red-600'}`}
            >
              {verification.valid
                ? `✓ Ledger verified (${verification.length} events)`
                : `✗ Tampering detected at event ${verification.brokenAt}`}
            </div>
            {verification.valid && verification.signatureValid && (
              <span data-testid="signed-indicator" className="inline-block mt-1 text-xs font-semibold text-teal-300 bg-teal-950 border border-teal-700 rounded px-2 py-0.5">
                🔏 Signed
              </span>
            )}
          </div>
        </div>
      )}

      <div data-testid="human-pct" className="bg-gray-900 border border-gray-800 rounded-lg p-4 mb-6 font-bold text-indigo-400">
        {humanContributionPct}% Human
      </div>

      <div className="flex items-center gap-4 mb-2">
        <button
          className="text-sm font-medium text-indigo-400 hover:text-indigo-300 underline"
          onClick={handleDownloadCertificate}
        >
          Download signed certificate
        </button>
      </div>
      <p data-testid="signing-caveat" className="text-xs text-gray-500 mb-6">
        The signature lets anyone re-verify a downloaded certificate offline using its embedded public
        key — obtained through a trusted channel. It does not attest the signer's identity, and does not
        protect against tampering by the signing server itself.
      </p>

      <ul className="space-y-2">
        {events.map((e) => (
          <li key={e.id} data-testid="provenance-event" className="bg-gray-900 border border-gray-800 rounded px-4 py-3 text-sm">
            <strong className={e.actorType === 'ai' ? 'text-indigo-400' : 'text-gray-300'}>{e.actorType}</strong>
            <span className="text-gray-600 mx-2">—</span>
            <span className="text-gray-300">{e.action} ({e.component})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
