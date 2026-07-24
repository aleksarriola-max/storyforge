import { describe, it, expect } from 'vitest';
import { eventWeight } from './contribution.js';

describe('eventWeight', () => {
  it('uses a valid contentLength as the weight', () => {
    expect(eventWeight({ metadata: { contentLength: 300 } })).toBe(300);
  });

  it('defaults to 1 when contentLength is missing', () => {
    expect(eventWeight({ metadata: {} })).toBe(1);
  });

  it('defaults to 1 when metadata is missing entirely', () => {
    expect(eventWeight({})).toBe(1);
  });

  it('defaults to 1 for a negative contentLength', () => {
    expect(eventWeight({ metadata: { contentLength: -5 } })).toBe(1);
  });

  it('defaults to 1 for a non-finite contentLength', () => {
    expect(eventWeight({ metadata: { contentLength: Infinity } })).toBe(1);
  });
});
