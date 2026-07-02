import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';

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
    expect(res.body).toEqual({ valid: true, length: 1, brokenAt: null });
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
});
