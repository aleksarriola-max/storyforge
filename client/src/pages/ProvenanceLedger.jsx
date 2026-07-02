import { useEffect, useState } from 'react';
import { getProvenance, verifyProvenance } from '../lib/apiClient.js';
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

  return (
    <div className="p-8">
      <h1 className="text-xl font-bold mb-4">Provenance Ledger</h1>
      {error && <div role="alert">{error}</div>}
      {verification && (
        <div
          role="status"
          className={`mb-4 font-bold ${verification.valid ? 'text-green-600' : 'text-red-600'}`}
        >
          {verification.valid
            ? `✓ Ledger verified (${verification.length} events)`
            : `✗ Tampering detected at event ${verification.brokenAt}`}
        </div>
      )}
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
