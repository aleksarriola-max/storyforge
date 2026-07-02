import { describe, it, expect } from 'vitest';
import { loadOrCreateKeyPair, createSigningService, verifySignature } from '../services/signingService.js';

describe('signingService', () => {
  it('signs a head and verifies its own signature', () => {
    const svc = createSigningService(loadOrCreateKeyPair());
    const sig = svc.sign('head-hash');
    expect(typeof sig).toBe('string');
    expect(svc.verify('head-hash', sig)).toBe(true);
  });

  it('fails to verify a signature against a different head', () => {
    const svc = createSigningService(loadOrCreateKeyPair());
    const sig = svc.sign('head-hash');
    expect(svc.verify('different-head', sig)).toBe(false);
  });

  it('exposes an SPKI PEM public key that verifySignature accepts', () => {
    const svc = createSigningService(loadOrCreateKeyPair());
    const sig = svc.sign('abc');
    expect(svc.publicKeyPem).toContain('BEGIN PUBLIC KEY');
    expect(verifySignature('abc', sig, svc.publicKeyPem)).toBe(true);
  });

  it('verifySignature returns false (no throw) on malformed input', () => {
    expect(verifySignature('abc', 'not-base64!!', 'not-a-pem')).toBe(false);
  });

  it('a signature does not verify under an unrelated key', () => {
    const a = createSigningService(loadOrCreateKeyPair());
    const b = createSigningService(loadOrCreateKeyPair());
    const sig = a.sign('abc');
    expect(verifySignature('abc', sig, b.publicKeyPem)).toBe(false);
  });
});
