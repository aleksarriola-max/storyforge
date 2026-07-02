import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';

describe('app-level error handling', () => {
  it('returns a JSON 404 for unknown routes', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body.error).toBeTruthy();
  });

  it('returns a JSON error (not an HTML page) when the request body is malformed JSON', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .post('/api/brief/generate')
      .set('Content-Type', 'application/json')
      .send('{ this is not valid json');
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body.error).toBeTruthy();
  });
});
