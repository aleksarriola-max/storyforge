import { useState } from 'react';
import { verifyCertificateInBrowser } from '../lib/certificateVerifier.js';

export default function VerifyCertificate() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [fileName, setFileName] = useState(null);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const certificate = JSON.parse(text);
      const verification = await verifyCertificateInBrowser(certificate);
      setResult(verification);
    } catch (err) {
      setError('Could not read or parse that file as a StoryForge certificate: ' + err.message);
    }
  }

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold tracking-tight text-gray-100 mb-1">Verify a Provenance Certificate</h1>
      <p className="text-sm text-gray-400 mb-6">
        Upload a certificate downloaded from StoryForge's Provenance Ledger.
        Verification runs entirely in this browser tab — the file is never
        sent to any server.
      </p>

      <div className="bg-gray-900 border border-gray-800 rounded-lg p-5 mb-4">
        <label className="block text-sm font-medium text-gray-300 mb-3">Certificate file (.json)</label>
        <input
          type="file"
          accept="application/json"
          onChange={handleFile}
          data-testid="certificate-file-input"
          className="text-sm text-gray-400"
        />
        {fileName && <p className="text-xs text-gray-500 mt-2">Checked: {fileName}</p>}
      </div>

      {error && (
        <div role="alert" className="text-red-600 text-sm bg-red-950 border border-red-800 rounded-lg p-4">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-2" data-testid="verify-result">
          <div
            role="status"
            className={`font-bold text-base p-4 rounded-lg border ${
              result.valid
                ? 'text-green-600 bg-green-950 border-green-800'
                : 'text-red-600 bg-red-950 border-red-800'
            }`}
          >
            {result.valid
              ? '✓ Certificate verified — chain intact and signature valid'
              : `✗ Verification failed${result.brokenAt ? ` at event ${result.brokenAt}` : ''}`}
          </div>
          <ul className="text-sm mt-3 space-y-1 text-gray-300">
            <li>Chain integrity: {result.chainValid ? '✓ intact' : '✗ broken'}</li>
            <li>Signature: {result.signatureValid ? '✓ valid' : '✗ invalid'}</li>
          </ul>
          <p className="text-xs text-gray-500 mt-4">
            This confirms the certificate hasn't been altered since it was
            signed, and that the signature matches the public key embedded
            in the file itself. It does not verify who that public key
            belongs to — that requires obtaining the key through a channel
            you trust independently of this file.
          </p>
        </div>
      )}
    </div>
  );
}
