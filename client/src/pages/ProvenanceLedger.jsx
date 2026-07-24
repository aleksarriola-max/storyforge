import { useEffect, useState } from 'react';
import { getProvenance, verifyProvenance, getCertificate } from '../lib/apiClient.js';
import { verifyCertificateInBrowser } from '../lib/certificateVerifier.js';
import { useProjectStore } from '../store/projectStore.js';
import { useProvenanceStore } from '../store/provenanceStore.js';
import HashChainDiagram from '../components/HashChainDiagram.jsx';

export default function ProvenanceLedger() {
  const activeProject = useProjectStore((s) => s.activeProject);
  const { events, humanContributionPct, setProvenance } = useProvenanceStore();
  const [error, setError] = useState(null);
  const [verification, setVerification] = useState(null);
  const [simulatedTamper, setSimulatedTamper] = useState(null);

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

  async function handleSimulateTamper() {
    const mutatedEvents = events.map((e, i) => (i === 0 ? { ...e, action: 'HACKED' } : e));
    const result = await verifyCertificateInBrowser({
      algorithm: 'ed25519',
      events: mutatedEvents,
      signature: verification?.signature,
      publicKey: verification?.publicKey,
    });
    setSimulatedTamper(result);
  }

  function handleResetSimulation() {
    setSimulatedTamper(null);
  }

  // The brokenAt to pass to the diagram: prefer the simulated result when active,
  // otherwise fall through to the real verification result.
  const diagramBrokenAt = simulatedTamper
    ? simulatedTamper.brokenAt
    : verification?.brokenAt ?? null;

  return (
    <div className="p-10 max-w-4xl mx-auto">
      {/* Page header */}
      <div className="mb-8">
        <p className="text-xs font-semibold text-indigo-400 uppercase tracking-widest mb-2">Tamper-evident record</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-100">Provenance Ledger</h1>
        <p className="text-sm text-gray-400 mt-2">Every AI and human contribution, hash-chained and cryptographically signed</p>
      </div>

      {error && (
        <div role="alert" className="text-red-600 text-sm bg-red-950 border border-red-800 rounded-xl p-4 mb-6">
          {error}
        </div>
      )}

      {/* Verification + stat row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">

        {/* Verification banner — spans 2 cols */}
        {verification && (
          <div className={`md:col-span-2 rounded-xl border p-5 shadow-xl flex items-start gap-3 ${
            verification.valid
              ? 'bg-green-950 border-green-800 shadow-green-950/40'
              : 'bg-red-950 border-red-800 shadow-red-950/40'
          }`}>
            <div className="flex-1">
              <div
                role="status"
                className={`font-bold text-base ${verification.valid ? 'text-green-600' : 'text-red-600'}`}
              >
                {verification.valid
                  ? `✓ Ledger verified (${verification.length} events)`
                  : `✗ Tampering detected at event ${verification.brokenAt}`}
              </div>
              {verification.valid && verification.signatureValid && (
                <span data-testid="signed-indicator" className="inline-block mt-2 text-xs font-semibold text-teal-300 bg-teal-950 border border-teal-700 rounded px-2 py-0.5">
                  🔏 Signed
                </span>
              )}
            </div>
          </div>
        )}

        {/* Human-pct compact card */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 shadow-xl shadow-black/30 flex flex-col justify-center">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Human</p>
          <div data-testid="human-pct" className="font-extrabold text-indigo-400 text-2xl tracking-tight">
            {humanContributionPct}% Human
          </div>
        </div>

      </div>

      {/* Simulated-tamper banner — visually distinct (amber, dashed), never mistaken for real state */}
      {simulatedTamper && (
        <div
          data-testid="simulated-tamper-banner"
          className="mb-6 rounded-xl border-2 border-dashed border-amber-600 bg-amber-950/40 p-5 shadow-xl shadow-amber-950/30"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-1">⚠ Simulated — local copy only</p>
              <p className="text-sm font-semibold text-amber-300">
                {simulatedTamper.valid
                  ? '✓ Still verifies (this mutation alone wasn\'t enough to break it — try tampering a different way)'
                  : `✗ Verification failed${simulatedTamper.brokenAt ? ` at event ${simulatedTamper.brokenAt}` : ''}`}
              </p>
              <ul className="text-xs text-amber-500/80 mt-1.5 space-y-0.5">
                <li>Chain integrity: {simulatedTamper.chainValid ? '✓ intact' : '✗ broken'}</li>
                <li>
                  Signature: {simulatedTamper.signatureValid ? '✓ still valid' : '✗ invalid'}
                  {simulatedTamper.chainValid === false && simulatedTamper.signatureValid && (
                    <span className="text-amber-700"> — it only covers the last event's hash, not this one</span>
                  )}
                </li>
              </ul>
              <p className="text-xs text-amber-600 mt-1.5">The real record on the server is completely unaffected.</p>
            </div>
            <button
              onClick={handleResetSimulation}
              className="shrink-0 text-xs font-semibold text-amber-400 border border-amber-700 rounded px-3 py-1.5 hover:bg-amber-900/40 transition-colors"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {/* Download + simulate tamper + caveat */}
      <div className="mb-6 flex flex-wrap items-start gap-x-6 gap-y-2">
        <div>
          <button
            className="text-sm font-semibold text-indigo-400 hover:text-indigo-300 hover:scale-[1.02] active:scale-[0.98] transition-all duration-150 underline"
            onClick={handleDownloadCertificate}
          >
            Download signed certificate
          </button>
        </div>
        <div>
          <button
            data-testid="simulate-tamper-btn"
            disabled={events.length === 0}
            onClick={handleSimulateTamper}
            className="text-sm font-semibold text-amber-400 hover:text-amber-300 border border-amber-800 rounded-lg px-4 py-1.5 hover:bg-amber-950/50 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150"
          >
            Simulate Tampering
          </button>
        </div>
        <p data-testid="signing-caveat" className="w-full text-xs text-gray-600 leading-relaxed">
          The signature lets anyone re-verify a downloaded certificate offline using its embedded public
          key — obtained through a trusted channel. It does not attest the signer's identity, and does not
          protect against tampering by the signing server itself.
        </p>
      </div>

      {/* Hash-chain diagram */}
      {events.length > 0 && (
        <div className="mb-4 bg-gray-900/60 border border-gray-800 rounded-xl px-4 overflow-hidden">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest pt-4 pb-1">Hash chain</p>
          <HashChainDiagram events={events} brokenAt={diagramBrokenAt} />
        </div>
      )}

      {/* Event list */}
      <ul className="space-y-2">
        {events.map((e, i) => (
          <li
            key={e.id}
            data-testid="provenance-event"
            className={`rounded-xl px-5 py-3.5 text-sm flex items-center gap-3 border transition-all duration-100 hover:border-gray-700 ${
              i % 2 === 0 ? 'bg-gray-900 border-gray-800' : 'bg-gray-900/60 border-gray-800/60'
            }`}
          >
            <strong className={`text-xs font-bold uppercase tracking-widest w-16 shrink-0 ${e.actorType === 'ai' ? 'text-indigo-400' : 'text-gray-400'}`}>
              {e.actorType}
            </strong>
            <span className="text-gray-600">—</span>
            <span className="text-gray-300">{e.action} <span className="text-gray-600">({e.component})</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
