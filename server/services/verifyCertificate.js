import { walkChain } from './hashChain.js';
import { verifySignature } from './signingService.js';

// Verify a self-contained provenance certificate offline: re-walk its event
// chain, re-derive the head, and check the signature against the certificate's
// OWN embedded public key. Verifiable relative to that public key only — it
// does NOT attest the key-holder's identity.
export function verifyCertificate(certificate) {
  // Only Ed25519 is supported. Reject anything else rather than silently
  // verifying a differently-labelled certificate as Ed25519.
  if (!certificate || !Array.isArray(certificate.events) || certificate.algorithm !== 'ed25519') {
    return { valid: false, chainValid: false, signatureValid: false, brokenAt: null };
  }
  const chain = walkChain(certificate.events);
  const head = certificate.events.length
    ? certificate.events[certificate.events.length - 1].entryHash
    : 'EMPTY';
  const signatureValid = verifySignature(head, certificate.signature, certificate.publicKey);
  return {
    valid: chain.valid && signatureValid,
    chainValid: chain.valid,
    signatureValid,
    brokenAt: chain.brokenAt,
  };
}
