import { describe, it, expect } from 'vitest';
import { generateBrief } from '../services/watsonxService.js';

describe('watsonxService.generateBrief', () => {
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
