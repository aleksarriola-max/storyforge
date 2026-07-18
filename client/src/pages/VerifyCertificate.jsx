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
      <h1 className="text-xl font-bold mb-2">Verify a Provenance Certificate</h1>
      <p className="text-sm text-gray-600 mb-4">
        Upload a certificate downloaded from StoryForge's Provenance Ledger.
        Verification runs entirely in this browser tab — the file is never
        sent to any server.
      </p>
      <input
        type="file"
        accept="application/json"
        onChange={handleFile}
        data-testid="certificate-file-input"
      />
      {fileName && <p className="text-xs text-gray-500 mt-2">Checked: {fileName}</p>}
      {error && <div role="alert" className="text-red-600 mt-4">{error}</div>}
      {result && (
        <div className="mt-4" data-testid="verify-result">
          <div role="status" className={`font-bold ${result.valid ? 'text-green-600' : 'text-red-600'}`}>
            {result.valid
              ? '✓ Certificate verified — chain intact and signature valid'
              : `✗ Verification failed${result.brokenAt ? ` at event ${result.brokenAt}` : ''}`}
          </div>
          <ul className="text-sm mt-2 space-y-1">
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