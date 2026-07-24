import { useState } from 'react';
import { verifyCertificateInBrowser } from '../lib/certificateVerifier.js';
import { formatTimestamp } from '../lib/format.js';
import { IconCheck, IconX } from '../components/Icons.jsx';

export default function VerifyCertificate() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [fileName, setFileName] = useState(null);
  const [certificate, setCertificate] = useState(null);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setCertificate(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const parsedCertificate = JSON.parse(text);
      const verification = await verifyCertificateInBrowser(parsedCertificate);
      setResult(verification);
      setCertificate(parsedCertificate);
    } catch (err) {
      setError('Could not read or parse that file as a StoryForge certificate: ' + err.message);
    }
  }

  return (
    <div className="p-10 max-w-4xl mx-auto">
      {/* Page header */}
      <div className="mb-8">
        <p className="text-xs font-semibold text-indigo-400 uppercase tracking-widest mb-2">Browser-only verification</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-100">Verify a Provenance Certificate</h1>
        <p className="text-sm text-gray-400 mt-2">
          Upload a certificate downloaded from StoryForge's Provenance Ledger.
          Verification runs entirely in this browser tab — the file is never sent to any server.
        </p>
      </div>

      {/* Upload card */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-7 shadow-xl shadow-black/30 mb-5">
        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-widest mb-3">Certificate file (.json)</label>
        <input
          type="file"
          accept="application/json"
          onChange={handleFile}
          data-testid="certificate-file-input"
          className="text-sm text-gray-400 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-indigo-950 file:text-indigo-300 hover:file:bg-indigo-900 transition-all duration-150"
        />
        {fileName && <p className="text-xs text-gray-600 mt-3">Checked: {fileName}</p>}
      </div>

      {error && (
        <div role="alert" className="text-red-600 text-sm bg-red-950 border border-red-800 rounded-xl p-4 shadow-xl shadow-red-950/30 mb-4">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-2" data-testid="verify-result">
          <div
            role="status"
            className={`font-bold text-base p-5 rounded-xl border shadow-xl flex items-center gap-2.5 ${
              result.valid
                ? 'text-green-600 bg-green-950 border-green-800 shadow-green-950/40'
                : 'text-red-600 bg-red-950 border-red-800 shadow-red-950/40'
            }`}
          >
            {result.valid ? <IconCheck className="text-xl shrink-0" /> : <IconX className="text-xl shrink-0" />}
            {result.valid
              ? 'Certificate verified — chain intact and signature valid'
              : `Verification failed${result.brokenAt ? ` at event ${result.brokenAt}` : ''}`}
          </div>
          <ul className="text-sm mt-4 space-y-2 text-gray-300">
            <li className="flex items-center gap-2">
              <span className={result.chainValid ? 'text-green-600' : 'text-red-600'}>
                {result.chainValid ? <IconCheck /> : <IconX />}
              </span>
              <span>Chain integrity: {result.chainValid ? 'intact' : 'broken'}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className={result.signatureValid ? 'text-green-600' : 'text-red-600'}>
                {result.signatureValid ? <IconCheck /> : <IconX />}
              </span>
              <span>Signature: {result.signatureValid ? 'valid' : 'invalid'}</span>
            </li>
          </ul>
          <p className="text-xs text-gray-600 mt-4 leading-relaxed">
            This confirms the certificate hasn't been altered since it was
            signed, and that the signature matches the public key embedded
            in the file itself. It does not verify who that public key
            belongs to — that requires obtaining the key through a channel
            you trust independently of this file.
          </p>

          {certificate && (
            <div data-testid="certificate-summary" className="mt-4 pt-4 border-t border-gray-800 text-xs text-gray-500 space-y-1">
              {certificate.generatedAt && <p>Generated: {formatTimestamp(certificate.generatedAt)}</p>}
              <p>Algorithm: {certificate.algorithm}</p>
              {certificate.chainHead && <p>Chain head: {certificate.chainHead.slice(0, 8)}…</p>}
              <p>{certificate.events?.length ?? 0} event(s)</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
