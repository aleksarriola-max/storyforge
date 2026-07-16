import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';
import { verifyCertificate } from '../services/verifyCertificate.js';
import { createSigningService, loadOrCreateKeyPair } from '../services/signingService.js';
import { DEV_TOKENS } from '../services/authService.js';

const BEARER = `Bearer ${DEV_TOKENS[0].token}`;

// Authenticated POST helper: seeds a human event as the dev user.
async function postEvent(app, projectId, body) {
  await request(app).post('/api/projects').set('Authorization', BEARER).send({ id: projectId, title: 'Test Project' });
  return request(app).post(`/api/provenance/${projectId}`).set('Authorization', BEARER).send(body);
}

describe('provenance routes', () => {
  it('GET returns empty events and 0 pct for an unknown project', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).get('/api/provenance/unknown-project');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events: [], humanContributionPct: 0 });
  });

  it('POST 401s without a bearer token', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/provenance/p1').send({ action: 'edit' });
    expect(res.status).toBe(401);
  });

  it('POST rejects a missing action', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await postEvent(app, 'p1', { component: 'brief' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/action/);
  });

  it('POST 404s when the project has never been created', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/provenance/never-created')
      .set('Authorization', BEARER)
      .send({ action: 'edit' });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/project/i);
  });

  it('POST records the authenticated user as a human actor, ignoring body-claimed identity', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const post = await postEvent(app, 'p1', {
      actorType: 'ai',
      actorId: 'someone-else',
      action: 'edit',
      component: 'brief',
    });
    expect(post.status).toBe(201);
    const res = await request(app).get('/api/provenance/p1');
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0].actorType).toBe('human');
    expect(res.body.events[0].actorId).toBe(DEV_TOKENS[0].id);
    expect(res.body.humanContributionPct).toBe(100);
  });

  it('POST with content computes and stores contentLength from its length', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit', content: 'hello world' });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.body.events[0].metadata.contentLength).toBe('hello world'.length);
  });

  it('POST rejects a non-string content with 400', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await postEvent(app, 'p1', { action: 'edit', content: 12345 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/content/i);
  });

  it('POST ignores a client-supplied metadata.contentLength when no content is given', async () => {
    const app = createApp({ db: createDb(':memory:') });
    // A forged weight with no real content behind it must not be stored.
    await postEvent(app, 'p1', { action: 'edit', metadata: { contentLength: 999999 } });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.body.events[0].metadata.contentLength).toBeUndefined();
  });

  it('POST recomputes contentLength from content even if metadata already claims a different value', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', {
      action: 'edit',
      content: 'short',
      metadata: { contentLength: 999999 },
    });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.body.events[0].metadata.contentLength).toBe('short'.length);
  });

  it('GET /:projectId/verify returns a valid result for an untampered chain', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body.brokenAt).toBeNull();
  });

  it('GET /:projectId/verify reflects tampering with the stored ledger', async () => {
    const db = createDb(':memory:');
    const app = createApp({ db });
    await postEvent(app, 'p1', { action: 'edit' });
    db.prepare("UPDATE provenance_events SET action = 'HACKED' WHERE project_id = 'p1'").run();
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(false);
    expect(res.body.brokenAt).toBeTypeOf('string');
  });

  it('POST then GET reflects the logged event and contribution pct', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit', component: 'brief' });
    const res = await request(app).get('/api/provenance/p1');
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.humanContributionPct).toBe(100);
  });

  it('GET /:projectId/verify includes a valid signature and public key', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit' });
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
    await postEvent(app, 'p1', { action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/certificate');
    expect(res.status).toBe(200);
    expect(verifyCertificate(res.body).valid).toBe(true);
  });

  it('a downloaded certificate fails verification once an event is altered', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await postEvent(app, 'p1', { action: 'edit' });
    const { body: cert } = await request(app).get('/api/provenance/p1/certificate');
    cert.events[0].action = 'TAMPERED';
    expect(verifyCertificate(cert).valid).toBe(false);
  });

  it('reports signatureValid:false when the signing keypair is misconfigured', async () => {
    const a = loadOrCreateKeyPair();
    const b = loadOrCreateKeyPair();
    const mismatched = createSigningService({ privateKey: a.privateKey, publicKey: b.publicKey });
    const app = createApp({ db: createDb(':memory:'), signingService: mismatched });
    await postEvent(app, 'p1', { action: 'edit' });
    const res = await request(app).get('/api/provenance/p1/verify');
    expect(res.body.signatureValid).toBe(false);
  });
});
