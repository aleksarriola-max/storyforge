import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { makeRequireAuth } from '../middleware/requireAuth.js';
import { loadUserStore, DEV_TOKENS } from '../services/authService.js';

function appWithProbe() {
  const app = express();
  const requireAuth = makeRequireAuth(loadUserStore());
  app.get('/probe', requireAuth, (req, res) => res.status(200).json({ user: req.user }));
  return app;
}

describe('makeRequireAuth', () => {
  it('401s when the Authorization header is missing', async () => {
    const res = await request(appWithProbe()).get('/probe');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/authentication/i);
  });

  it('401s when the scheme is not Bearer', async () => {
    const res = await request(appWithProbe()).get('/probe').set('Authorization', 'Basic abc');
    expect(res.status).toBe(401);
  });

  it('401s on an unknown token', async () => {
    const res = await request(appWithProbe()).get('/probe').set('Authorization', 'Bearer nope');
    expect(res.status).toBe(401);
  });

  it('sets req.user and passes through on a valid token', async () => {
    const res = await request(appWithProbe())
      .get('/probe')
      .set('Authorization', `Bearer ${DEV_TOKENS[0].token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: DEV_TOKENS[0].id, name: DEV_TOKENS[0].name });
  });
});
