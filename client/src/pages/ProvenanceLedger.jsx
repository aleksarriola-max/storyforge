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
    <div className="p-8">
      <h1 className="text-xl font-bold mb-4">Provenance Ledger</h1>
      {error && <div role="alert">{error}</div>}
      {verification && (
        <div className="mb-4 flex items-center gap-3">
          <div
            role="status"
            className={`font-bold ${verification.valid ? 'text-green-600' : 'text-red-600'}`}
          >
            {verification.valid
              ? `✓ Ledger verified (${verification.length} events)`
              : `✗ Tampering detected at event ${verification.brokenAt}`}
          </div>
          {verification.valid && verification.signatureValid && (
            <span data-testid="signed-indicator" className="text-teal-600 font-bold">
              🔏 Signed
            </span>
          )}
        </div>
      )}
      <button className="mb-2 underline text-blue-600" onClick={handleDownloadCertificate}>
        Download signed certificate
      </button>
      <p data-testid="signing-caveat" className="text-xs text-gray-500 mb-4">
        The signature lets anyone re-verify a downloaded certificate offline using its embedded public
        key — obtained through a trusted channel. It does not attest the signer’s identity, and does not
        protect against tampering by the signing server itself.
      </p>
      <div data-testid="human-pct" className="mb-4 font-bold">
        {humanContributionPct}% Human
      </div>
      <ul>
        {events.map((e) => (
          <li key={e.id} data-testid="provenance-event">
            <strong>{e.actorType}</strong> — {e.action} ({e.component})
          </li>
        ))}
      </ul>
    </div>
  );
}
