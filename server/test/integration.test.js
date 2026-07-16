import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDb } from '../db/db.js';
import { DEV_TOKENS } from '../services/authService.js';

const BEARER = `Bearer ${DEV_TOKENS[0].token}`;

// End-to-end across BOTH routes on one shared app+db. Each route is unit-tested
// in isolation elsewhere; this guards the contract between them — that an event
// written by the brief route is readable, correctly shaped, and counted by the
// provenance route.
describe('brief generation → provenance ledger (cross-route)', () => {
  it('persists the ai generation event so the provenance route can read it back', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const projectId = 'proj-integration';
    await request(app).post('/api/projects').set('Authorization', BEARER).send({ id: projectId });

    const gen = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId, roughIdea: 'A campaign about honest gear', client: 'Meridian' });
    expect(gen.status).toBe(200);

    const prov = await request(app).get(`/api/provenance/${projectId}`);
    expect(prov.status).toBe(200);
    expect(prov.body.events).toHaveLength(1);
    expect(prov.body.events[0].actorType).toBe('ai');
    expect(prov.body.events[0].component).toBe('brief');
    expect(prov.body.events[0].metadata.model).toBe('ibm/granite-13b-instruct-v2');
    // one ai event, no human events → 0% human contribution
    expect(prov.body.humanContributionPct).toBe(0);
  });

  it('reflects a mixed human/ai ledger in the human-contribution percentage, weighted by content size', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const projectId = 'proj-mixed';
    await request(app).post('/api/projects').set('Authorization', BEARER).send({ id: projectId });

    const gen = await request(app)
      .post('/api/brief/generate')
      .set('Authorization', BEARER)
      .send({ projectId, roughIdea: 'idea' });
    const aiContentLength = gen.body.event.metadata.contentLength;
    expect(aiContentLength).toBeGreaterThan(0);

    // Give the human event a content string of the SAME length as the AI
    // event's, so the two carry equal weight and the expected result is
    // exactly 50% — independent of the mocked brief's exact size.
    await request(app)
      .post(`/api/provenance/${projectId}`)
      .set('Authorization', BEARER)
      .send({ action: 'edit', component: 'brief', content: 'x'.repeat(aiContentLength) });

    const prov = await request(app).get(`/api/provenance/${projectId}`);
    expect(prov.body.events).toHaveLength(2);
    expect(prov.body.humanContributionPct).toBe(50); // equal weight → 50%
  });
});
