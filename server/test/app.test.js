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

describe('CORS headers', () => {
  it('sends Access-Control-Allow-Origin: * by default (no ALLOWED_ORIGIN set)', async () => {
    delete process.env.ALLOWED_ORIGIN;
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://example.com');
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('reflects a matching origin when ALLOWED_ORIGIN is set to that origin', async () => {
    process.env.ALLOWED_ORIGIN = 'https://storyforge.example.com';
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://storyforge.example.com');
    expect(res.headers['access-control-allow-origin']).toBe('https://storyforge.example.com');
    delete process.env.ALLOWED_ORIGIN;
  });

  it('responds 204 to an OPTIONS preflight request', async () => {
    delete process.env.ALLOWED_ORIGIN;
    const app = createApp({ db: createDb(':memory:') });
    const res = await request(app)
      .options('/api/health')
      .set('Origin', 'https://example.com');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-methods']).toMatch(/POST/);
  });
});