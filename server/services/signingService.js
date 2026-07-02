import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  createPublicKey,
  createPrivateKey,
} from 'node:crypto';

// Verify an Ed25519 signature (base64) over a head string against an SPKI PEM
// public key. Pure and standalone so an offline third party can reuse it.
// Returns false rather than throwing on any malformed input.
export function verifySignature(head, signatureB64, publicKeyPem) {
  try {
    const key = createPublicKey(publicKeyPem);
    return cryptoVerify(null, Buffer.from(String(head)), key, Buffer.from(signatureB64, 'base64'));
  } catch {
    return false;
  }
}

// Load an operator-supplied keypair from env, or generate an ephemeral one.
// The ephemeral warning is suppressed under tests to keep output pristine.
export function loadOrCreateKeyPair() {
  const privPem = process.env.PROVENANCE_SIGNING_KEY;
  const pubPem = process.env.PROVENANCE_PUBLIC_KEY;
  if (privPem && pubPem) {
    try {
      return { privateKey: createPrivateKey(privPem), publicKey: createPublicKey(pubPem) };
    } catch {
      // fall through to ephemeral generation
    }
  }
  if (process.env.NODE_ENV !== 'test') {
    console.warn(
      '[signingService] No PROVENANCE_SIGNING_KEY/PROVENANCE_PUBLIC_KEY set — ' +
        'generating an ephemeral Ed25519 keypair. Signatures will not persist across restarts.'
    );
  }
  return generateKeyPairSync('ed25519');
}

export function createSigningService({ privateKey, publicKey }) {
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  return {
    publicKeyPem,
    sign(head) {
      return cryptoSign(null, Buffer.from(String(head)), privateKey).toString('base64');
    },
    verify(head, signatureB64, publicKeyPemArg) {
      return verifySignature(head, signatureB64, publicKeyPemArg ?? publicKeyPem);
    },
  };
}
