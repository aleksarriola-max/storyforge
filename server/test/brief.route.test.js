import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';

describe('POST /api/brief/generate', () => {
  it('returns 400 when projectId is missing', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/brief/generate').send({ roughIdea: 'idea' });
    expect(res.status).toBe(400);
  });

  it('returns 400 when roughIdea is missing', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).post('/api/brief/generate').send({ projectId: 'p1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/roughIdea/);
  });

  it('generates a brief and logs an ai provenance event', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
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
  });
});
