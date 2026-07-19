import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';
import { createBriefRouter } from '../routes/brief.js';
import { DEV_TOKENS } from '../services/authService.js';

const BEARER = `Bearer ${DEV_TOKENS[0].token}`;

describe('POST /api/brief/generate', () => {
  it('401s without a bearer token', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1', roughIdea: 'idea' });
    expect(res.status).toBe(401);
  });

  it('returns 400 when projectId is missing', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ roughIdea: 'idea' });
    expect(res.status).toBe(400);
  });

  it('returns 400 when roughIdea is missing', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId: 'p1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/roughIdea/);
  });

  it('returns 404 when the project has never been created', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId: 'never-created', roughIdea: 'idea' });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/project/i);
  });

  it('generates a brief and logs an ai provenance event', async () => {
    const app = createApp({ db: createDb(':memory:') });
    await request(app).post('/api/projects').set('Authorization', BEARER).send({ id: 'p1', title: 'Test' });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({
        projectId: 'p1',
        roughIdea: 'A sustainable outdoor gear campaign',
        medium: 'Brand Campaign',
        client: 'Meridian',
      });
    expect(res.status).toBe(200);
    expect(res.body.brief.medium).toBe('Brand Campaign');
    expect(res.body.event.actorType).toBe('ai');
    expect(res.body.event.component).toBe('brief');
    expect(res.body.event.metadata.contentLength).toBeTypeOf('number');
    expect(res.body.event.metadata.contentLength).toBeGreaterThan(0);
  });
});

// Router-level tests with injected services, to exercise failure paths that
// the real (always-succeeding) mocked watsonxService can't produce. These mount
// the router directly with a pass-through requireAuth (auth is covered by the
// createApp tests above and requireAuth's own tests).
describe('brief router error mapping', () => {
  const okBrief = {
    title: 't',
    _meta: { model: 'ibm/granite-13b-instruct-v2', temperature: 0.6, tokens: 200 },
  };
  const passThroughAuth = (req, res, next) => next();

  function makeApp({ watsonxService, provenanceService, projectsService } = {}) {
    const app = express();
    app.use(express.json());
    app.use(
      '/api/brief',
      createBriefRouter({
        watsonxService: watsonxService || { generateBrief: async () => okBrief },
        provenanceService: provenanceService || { addEvent: () => ({ id: 'e1' }) },
        projectsService: projectsService || { projectExists: () => true },
        requireAuth: passThroughAuth,
      })
    );
    return app;
  }

  it('returns 502 when the generation service throws (upstream failure)', async () => {
    const app = makeApp({
      watsonxService: { generateBrief: async () => { throw new Error('watsonx request timed out'); } },
    });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1', roughIdea: 'a real idea' });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/timed out/);
  });

  it('still returns the brief when provenance logging fails after a successful generation', async () => {
    const app = makeApp({
      provenanceService: { addEvent: () => { throw new Error('database is locked'); } },
    });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1', roughIdea: 'a real idea' });
    expect(res.status).toBe(200);
    expect(res.body.brief.title).toBe('t');
    expect(res.body.event).toBeNull();
    expect(res.body.provenanceError).toMatch(/locked/);
  });

  it('still returns 400 (not 502) for a missing roughIdea, without calling the service', async () => {
    let called = false;
    const app = makeApp({
      watsonxService: { generateBrief: async () => { called = true; return okBrief; } },
    });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1' });
    expect(res.status).toBe(400);
    expect(called).toBe(false);
  });

  it('returns 404 for an unknown project without calling the service', async () => {
    let called = false;
    const app = makeApp({
      watsonxService: { generateBrief: async () => { called = true; return okBrief; } },
      projectsService: { projectExists: () => false },
    });
    const res = await request(app)
      .post('/api/brief/generate')
      .send({ projectId: 'never-created', roughIdea: 'idea' });
    expect(res.status).toBe(404);
    expect(called).toBe(false);
  });
});
