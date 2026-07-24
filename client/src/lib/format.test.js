import { describe, it, expect } from 'vitest';
import { formatTimestamp } from './format.js';

describe('formatTimestamp', () => {
  it('formats a real ISO string into a non-empty string', () => {
    const result = formatTimestamp('2026-07-24T02:05:19.993Z');
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('returns null for undefined', () => {
    expect(formatTimestamp(undefined)).toBeNull();
  });

  it('returns null for null', () => {
    expect(formatTimestamp(null)).toBeNull();
  });

  it('returns null for an invalid date string', () => {
    expect(formatTimestamp('not-a-date')).toBeNull();
  });
});
