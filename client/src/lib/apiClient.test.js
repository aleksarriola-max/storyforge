import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateBrief, getProvenance, verifyProvenance, getCertificate, ensureProject } from './apiClient.js';

describe('apiClient', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it('generateBrief resolves with brief and event on success', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ brief: { title: 'X' }, event: { id: 'e1' } }),
    });
    const result = await generateBrief({ projectId: 'p1', roughIdea: 'idea' });
    expect(result.brief.title).toBe('X');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/brief/generate',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('generateBrief throws with the server error message on failure', async () => {
    global.fetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'roughIdea is required' }) });
    await expect(generateBrief({ projectId: 'p1', roughIdea: '' })).rejects.toThrow('roughIdea is required');
  });

  it('getProvenance resolves with events and humanContributionPct', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ events: [], humanContributionPct: 0 }) });
    const result = await getProvenance('p1');
    expect(result.humanContributionPct).toBe(0);
  });

  it('verifyProvenance GETs the verify endpoint and resolves the result', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ valid: true, length: 2, brokenAt: null }),
    });
    const result = await verifyProvenance('p1');
    expect(result).toEqual({ valid: true, length: 2, brokenAt: null });
    expect(global.fetch).toHaveBeenCalledWith('/api/provenance/p1/verify');
  });

  it('getCertificate GETs the certificate endpoint and resolves the JSON', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ projectId: 'p1', events: [] }) });
    const result = await getCertificate('p1');
    expect(result.projectId).toBe('p1');
    expect(global.fetch).toHaveBeenCalledWith('/api/provenance/p1/certificate');
  });

  it('generateBrief sends an Authorization bearer header', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ brief: {}, event: {} }) });
    await generateBrief({ projectId: 'p1', roughIdea: 'idea' });
    const [, options] = global.fetch.mock.calls[0];
    expect(options.headers.Authorization).toMatch(/^Bearer .+/);
  });

  it('getProvenance sends no Authorization header (reads are public)', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ events: [], humanContributionPct: 0 }) });
    await getProvenance('p1');
    const [, options] = global.fetch.mock.calls[0];
    // getProvenance calls fetch(url) with no options object at all.
    expect(options).toBeUndefined();
  });

  it('ensureProject sends an authenticated POST with id and title', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ project: { id: 'p1', title: 'T', createdAt: 'x' } }),
    });
    const result = await ensureProject({ id: 'p1', title: 'T' });
    expect(result.project.id).toBe('p1');
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe('/api/projects');
    expect(options.headers.Authorization).toMatch(/^Bearer .+/);
    expect(JSON.parse(options.body)).toEqual({ id: 'p1', title: 'T' });
  });
});
