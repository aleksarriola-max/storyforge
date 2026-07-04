import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';
import { DEV_TOKENS } from '../services/authService.js';

const BEARER = `Bearer ${DEV_TOKENS[0].token}`;

describe('POST /api/projects', () => {
  it('401s without a bearer token', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/projects').send({ id: 'p1' });
    expect(res.status).toBe(401);
  });

  it('creates and returns a project', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', BEARER)
      .send({ id: 'p1', title: 'Meridian' });
    expect(res.status).toBe(200);
    expect(res.body.project).toEqual({
      id: 'p1',
      title: 'Meridian',
      createdAt: expect.any(String),
    });
  });

  it('is idempotent: a repeat call returns the original project, ignoring a new title', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const first = await request(app)
      .post('/api/projects')
      .set('Authorization', BEARER)
      .send({ id: 'p1', title: 'Original' });
    const second = await request(app)
      .post('/api/projects')
      .set('Authorization', BEARER)
      .send({ id: 'p1', title: 'Different' });
    expect(second.status).toBe(200);
    expect(second.body.project).toEqual(first.body.project);
    expect(second.body.project.title).toBe('Original');
  });

  it('rejects a missing id with 400', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', BEARER)
      .send({ title: 'No id' });
    expect(res.status).toBe(400);
  });
});
