import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';
import { verifyCertificate } from '../services/verifyCertificate.js';
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';

describe('provenance routes', () => {
  it('GET returns empty events and 0 pct for an unknown project', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).get('/api/provenance/unknown-project');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events: [], humanContributionPct: 0 });
  });

  it('POST rejects an invalid actorType', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/provenance/p1').send({ actorType: 'robot', action: 'do' });
    expect(res.status).toBe(400);
  });

  it('POST rejects a valid actorType with a missing action', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/provenance/p1').send({ actorType: 'human' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/action/);
  });

  it('GET /:projectId/verify returns a valid result for an untampered chain', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body.brokenAt).toBeNull();
  });

  it('GET /:projectId/verify reflects tampering with the stored ledger', async () => {
    const db = createDb(':memory:');
    const app = createApp({ db });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    db.prepare("UPDATE provenance_events SET action = 'HACKED' WHERE project_id = 'p1'").run();
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(false);
    expect(res.body.brokenAt).toBeTypeOf('string');
  });

  it('POST then GET reflects the logged event and contribution pct', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app)
      .post('/api/provenance/p1')
      .send({ actorType: 'human', action: 'edit', component: 'brief' });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.humanContributionPct).toBe(100);
  });

  it('GET /:projectId/verify includes a valid signature and public key', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
    expect(res.body.signatureValid).toBe(true);
    expect(res.body.publicKey).toContain('BEGIN PUBLIC KEY');
    expect(typeof res.body.signature).toBe('string');
    expect(typeof res.body.chainHead).toBe('string');
  });

  it('GET /:projectId/certificate returns a certificate that verifies offline', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/certificate');
    expect(res.status).toBe(200);
    expect(verifyCertificate(res.body).valid).toBe(true);
  });

  it('a downloaded certificate fails verification once an event is altered', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    const { body: cert } = await request(app).get('/api/provenance/p1/certificate');
    cert.events[0].action = 'TAMPERED';
    expect(verifyCertificate(cert).valid).toBe(false);
  });

  it('reports signatureValid:false when the signing keypair is misconfigured', async () => {
    // A signing service whose public key does not match its private key: sign
    // uses one private key, but verify/publicKeyPem expose an unrelated public
    // key, so the route's self-verify fails — the one non-trivial way
    // signatureValid can be false.
    const a = loadOrCreateKeyPair();
    const b = loadOrCreateKeyPair();
    const mismatched = createSigningService({ privateKey: a.privateKey, publicKey: b.publicKey });
    const app = createApp({ db: createDb(':memory:'), signingService: mismatched });
    await request(app).post('/api/provenance/p1').send({ actorType: 'human', action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.body.signatureValid).toBe(false);
  });
});
