import { describe, it, expect } from 'vitest';
import { createDb } from '../db/db.js';
import { createProvenanceService } from '../services/provenanceService.js';
import { createProjectsService } from '../services/projectsService.js';
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';
import { verifyCertificate } from '../services/verifyCertificate.js';

// Build a real certificate the way buildCertificate (Task 4) will, but inline
// here so this task doesn't depend on Task 4.
function makeCertificate({ mutate } = {}) {
  const db = createDb(':memory:');
  const service = createProvenanceService(db);
  const projects = createProjectsService(db);
  const signing = createSigningService(loadOrCreateKeyPair());
  projects.ensureProject({ id: 'p' });
  service.addEvent({ projectId: 'p', actorType: 'human', action: 'a' });
  service.addEvent({ projectId: 'p', actorType: 'ai', action: 'b' });
  const events = service.getEvents('p');
  const head = events[events.length - 1].entryHash;
  const cert = {
    projectId: 'p',
    events,
    chainHead: head,
    signature: signing.sign(head),
    publicKey: signing.publicKeyPem,
    algorithm: 'ed25519',
  };
  if (mutate) mutate(cert, signing);
  return cert;
}

describe('verifyCertificate', () => {
  it('accepts a well-formed certificate', () => {
    expect(verifyCertificate(makeCertificate())).toEqual({
      valid: true, chainValid: true, signatureValid: true, brokenAt: null,
    });
  });

  it('rejects a certificate with a mutated event (chain broken)', () => {
    const cert = makeCertificate({ mutate: (c) => { c.events[0].action = 'HACKED'; } });
    const result = verifyCertificate(cert);
    expect(result.chainValid).toBe(false);
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe(cert.events[0].id);
  });

  it('rejects a certificate with a garbage signature', () => {
    const cert = makeCertificate({ mutate: (c) => { c.signature = 'AAAA'; } });
    const result = verifyCertificate(cert);
    expect(result.signatureValid).toBe(false);
    expect(result.valid).toBe(false);
  });

  it('rejects a certificate signed by an unrelated key', () => {
    const cert = makeCertificate({
      mutate: (c) => { c.publicKey = createSigningService(loadOrCreateKeyPair()).publicKeyPem; },
    });
    expect(verifyCertificate(cert).signatureValid).toBe(false);
  });

  it('returns all-false without throwing on a malformed certificate', () => {
    expect(verifyCertificate({})).toEqual({
      valid: false, chainValid: false, signatureValid: false, brokenAt: null,
    });
  });

  it('rejects a certificate that declares an unsupported algorithm', () => {
    const cert = makeCertificate({ mutate: (c) => { c.algorithm = 'rsa'; } });
    expect(verifyCertificate(cert)).toEqual({
      valid: false, chainValid: false, signatureValid: false, brokenAt: null,
    });
  });

  it('accepts an empty-project certificate (head EMPTY, no events)', () => {
    const signing = createSigningService(loadOrCreateKeyPair());
    const cert = {
      projectId: 'empty',
      events: [],
      chainHead: 'EMPTY',
      signature: signing.sign('EMPTY'),
      publicKey: signing.publicKeyPem,
      algorithm: 'ed25519',
    };
    expect(verifyCertificate(cert)).toEqual({
      valid: true, chainValid: true, signatureValid: true, brokenAt: null,
    });
  });
});
