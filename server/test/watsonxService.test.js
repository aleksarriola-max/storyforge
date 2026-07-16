import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateBrief, generateBriefReal } from '../services/watsonxService.js';

describe('watsonxService.generateBrief (mocked path — no credentials configured)', () => {
  it('throws when roughIdea is empty', async () => {
    await expect(generateBrief('')).rejects.toThrow('roughIdea is required');
  });

  it('returns a structured brief including the requested medium and client', async () => {
    const brief = await generateBrief('A sustainable outdoor gear campaign', {
      medium: 'Video / Film',
      client: 'Meridian',
    });
    expect(brief.medium).toBe('Video / Film');
    expect(brief.title).toContain('Meridian');
    expect(brief.deliverables.length).toBeGreaterThan(0);
    expect(brief._meta.model).toBe('ibm/granite-13b-instruct-v2');
    expect(brief._meta.mocked).toBe(true);
  });
});

describe('watsonxService.generateBrief dispatches to the real call when credentials are configured', () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    process.env.WATSONX_API_KEY = 'test-key';
    process.env.WATSONX_PROJECT_ID = 'test-project';
    process.env.WATSONX_URL = 'https://example.test';
    global.fetch = vi.fn();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.restoreAllMocks();
  });

  it('validates roughIdea before making any network call', async () => {
    await expect(generateBrief('')).rejects.toThrow('roughIdea is required');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('calls the real IAM token exchange then the Granite chat endpoint, and returns a parsed brief', async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'iam-token-abc', expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'Meridian — Creative Brief',
                  audience: 'Real audience',
                  medium: 'Video / Film',
                  tone: 'Honest',
                  emotionalTarget: 'Trust',
                  constraints: ['No clichés'],
                  deliverables: ['Hero film'],
                  originality_notes: 'Grounded in the rough idea',
                  risk_flags: [],
                }),
              },
            },
          ],
          usage: { total_tokens: 42 },
        }),
      });

    const brief = await generateBrief('A sustainable outdoor gear campaign', {
      medium: 'Video / Film',
      client: 'Meridian',
    });

    expect(global.fetch).toHaveBeenCalledTimes(2);
    const [iamUrl, iamOptions] = global.fetch.mock.calls[0];
    expect(iamUrl).toBe('https://iam.cloud.ibm.com/identity/token');
    expect(iamOptions.body).toContain('apikey=test-key');

    const [chatUrl, chatOptions] = global.fetch.mock.calls[1];
    expect(chatUrl).toContain('https://example.test/ml/v1/text/chat');
    expect(chatOptions.headers.Authorization).toBe('Bearer iam-token-abc');
    const sentBody = JSON.parse(chatOptions.body);
    expect(sentBody.project_id).toBe('test-project');

    expect(brief.title).toBe('Meridian — Creative Brief');
    expect(brief.medium).toBe('Video / Film');
    expect(brief.deliverables).toEqual(['Hero film']);
    expect(brief._meta.mocked).toBe(false);
    expect(brief._meta.tokens).toBe(42);
  });

  it('throws a clear error when the IAM token exchange fails', async () => {
    global.fetch.mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'bad api key' });

    await expect(generateBrief('idea')).rejects.toThrow(/IAM/i);
  });

  it('throws a clear error when the Granite chat call fails', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'iam-token-abc' }) })
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'upstream error' });

    await expect(generateBrief('idea')).rejects.toThrow(/watsonx/i);
  });

  it('throws a clear error when the model response is not valid JSON', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'iam-token-abc' }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: 'not json at all' } }], usage: {} }),
      });

    await expect(generateBrief('idea')).rejects.toThrow(/parse/i);
  });
});

describe('generateBriefReal (direct, explicit config — no env mutation needed)', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the provided config directly without touching process.env', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'tok' }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'T',
                  audience: 'A',
                  medium: 'M',
                  tone: 'T',
                  emotionalTarget: 'E',
                  constraints: [],
                  deliverables: [],
                  originality_notes: 'N',
                  risk_flags: [],
                }),
              },
            },
          ],
          usage: { total_tokens: 7 },
        }),
      });

    const brief = await generateBriefReal('idea', {}, {
      apiKey: 'k',
      projectId: 'p',
      baseUrl: 'https://example.test',
      modelId: 'ibm/granite-4-h-small',
    });

    expect(brief._meta.model).toBe('ibm/granite-4-h-small');
    expect(brief._meta.tokens).toBe(7);
  });
});
