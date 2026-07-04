import { describe, it, expect } from 'vitest';
import { loadUserStore, resolvePrincipal, DEV_TOKENS } from '../services/authService.js';

describe('authService', () => {
  it('resolves a known dev token to its principal', () => {
    const store = loadUserStore();
    const principal = resolvePrincipal(store, DEV_TOKENS[0].token);
    expect(principal).toEqual({ id: DEV_TOKENS[0].id, name: DEV_TOKENS[0].name });
  });

  it('returns null for an unknown token', () => {
    expect(resolvePrincipal(loadUserStore(), 'not-a-real-token')).toBeNull();
  });

  it('returns null for an empty or missing token', () => {
    const store = loadUserStore();
    expect(resolvePrincipal(store, '')).toBeNull();
    expect(resolvePrincipal(store, undefined)).toBeNull();
  });

  it('keys the store on the token hash, not plaintext', () => {
    const store = loadUserStore();
    // The raw token is not a key; only its hash is.
    expect(store.has(DEV_TOKENS[0].token)).toBe(false);
  });
});
