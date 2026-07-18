import { describe, it, expect } from 'vitest';
import { verifyCertificateInBrowser } from './certificateVerifier.js';

// Build a synthetic certificate using only Web Crypto (no server dependency).
// This produces the exact same structure the server emits, so the verifier
// gets a real round-trip test.
async function makeCertificate({ mutate } = {}) {
  // Generate an ephemeral Ed25519 keypair.
  const keyPair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);

  // Export public key as SPKI PEM -- same format Node's signingService produces.
  const spkiDer = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const b64 = btoa(String.fromCharCode(...new Uint8Array(spkiDer)));
  const lines = b64.match(/.{1,64}/g).join('\n');
  const publicKeyPem = `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----\n`;

  // Build two synthetic events with the same hash-chain logic the server uses.
  async function sha256Hex(input) {
    const bytes = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function canonicalize(event) {
    const stableStringify = (v) => {
      if (v === null || typeof v !== 'object') return JSON.stringify(v);
      if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
      const keys = Object.keys(v).sort();
      return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
    };
    return [
      event.id, event.projectId, event.timestamp, event.actorType,
      event.actorId ?? '', event.action, event.component ?? '',
      stableStringify(event.metadata ?? {}),
    ].join('\n');
  }

  const e1Base = { id: 'e1', projectId: 'p', timestamp: '2024-01-01T00:00:00.000Z', actorType: 'human', action: 'create' };
  const e1Hash = await sha256Hex('' + '\n' + canonicalize(e1Base));
  const e1 = { ...e1Base, prevHash: null, entryHash: e1Hash };

  const e2Base = { id: 'e2', projectId: 'p', timestamp: '2024-01-01T01:00:00.000Z', actorType: 'ai', action: 'generate' };
  const e2Hash = await sha256Hex(e1Hash + '\n' + canonicalize(e2Base));
  const e2 = { ...e2Base, prevHash: e1Hash, entryHash: e2Hash };

  const events = [e1, e2];
  const head = e2Hash;

  // Sign the head using the private key.
  const headBytes = new TextEncoder().encode(String(head));
  const sigBuf = await crypto.subtle.sign('Ed25519', keyPair.privateKey, headBytes);
  const signature = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));

  const cert = { projectId: 'p', events, chainHead: head, signature, publicKey: publicKeyPem, algorithm: 'ed25519' };
  if (mutate) mutate(cert);
  return cert;
}

describe('verifyCertificateInBrowser', () => {
  it('accepts a well-formed certificate', async () => {
    const cert = await makeCertificate();
    const result = await verifyCertificateInBrowser(cert);
    expect(result).toEqual({ valid: true, chainValid: true, signatureValid: true, brokenAt: null });
  });

  it('rejects a certificate with a mutated event (chain broken)', async () => {
    const cert = await makeCertificate({ mutate: (c) => { c.events[0].action = 'HACKED'; } });
    const result = await verifyCertificateInBrowser(cert);
    expect(result.chainValid).toBe(false);
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe('e1');
  });

  it('rejects a certificate with a garbage signature', async () => {
    const cert = await makeCertificate({ mutate: (c) => { c.signature = 'AAAA'; } });
    const result = await verifyCertificateInBrowser(cert);
    expect(result.signatureValid).toBe(false);
    expect(result.valid).toBe(false);
  });

  it('rejects a certificate signed by an unrelated key', async () => {
    const unrelated = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
    const spki = await crypto.subtle.exportKey('spki', unrelated.publicKey);
    const b64 = btoa(String.fromCharCode(...new Uint8Array(spki)));
    const lines = b64.match(/.{1,64}/g).join('\n');
    const unrelatedPem = `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----\n`;
    const cert = await makeCertificate({ mutate: (c) => { c.publicKey = unrelatedPem; } });
    const result = await verifyCertificateInBrowser(cert);
    expect(result.signatureValid).toBe(false);
    expect(result.valid).toBe(false);
  });

  it('returns all-false without throwing on a malformed certificate', async () => {
    expect(await verifyCertificateInBrowser({})).toEqual({
      valid: false, chainValid: false, signatureValid: false, brokenAt: null,
    });
    expect(await verifyCertificateInBrowser(null)).toEqual({
      valid: false, chainValid: false, signatureValid: false, brokenAt: null,
    });
  });

  it('accepts a valid empty-events certificate (head EMPTY)', async () => {
    const keyPair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
    const spkiDer = await crypto.subtle.exportKey('spki', keyPair.publicKey);
    const b64 = btoa(String.fromCharCode(...new Uint8Array(spkiDer)));
    const lines = b64.match(/.{1,64}/g).join('\n');
    const publicKeyPem = `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----\n`;
    const headBytes = new TextEncoder().encode('EMPTY');
    const sigBuf = await crypto.subtle.sign('Ed25519', keyPair.privateKey, headBytes);
    const signature = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));
    const cert = { projectId: 'empty', events: [], chainHead: 'EMPTY', signature, publicKey: publicKeyPem, algorithm: 'ed25519' };
    expect(await verifyCertificateInBrowser(cert)).toEqual({
      valid: true, chainValid: true, signatureValid: true, brokenAt: null,
    });
  });
});