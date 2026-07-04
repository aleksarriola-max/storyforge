import { createHash } from 'node:crypto';

// Dev tokens used when AUTH_TOKENS is not configured. Exported so tests (and a
// local dev client) can authenticate against the default store. NOT for
// production — bearer tokens attribute a write to the token HOLDER, verified by
// the server; they do not prove the holder's real-world identity, and are only
// as secret as the transport.
export const DEV_TOKENS = [
  { token: 'dev-token-ana', id: 'ana', name: 'Ana Reyes' },
  { token: 'dev-token-marco', id: 'marco', name: 'Marco Lim' },
];

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

// Build Map<sha256(token), { id, name }>. Never stores plaintext tokens.
// Skips malformed entries (missing token/id) rather than hashing "undefined"
// into a bogus principal.
function buildStore(entries) {
  const store = new Map();
  for (const { token, id, name } of entries) {
    if (!token || !id) continue;
    store.set(hashToken(token), { id, name });
  }
  return store;
}

export function loadUserStore() {
  const raw = process.env.AUTH_TOKENS;
  if (raw) {
    try {
      return buildStore(JSON.parse(raw));
    } catch {
      console.error('[authService] AUTH_TOKENS is not valid JSON — falling back to dev tokens.');
    }
  }
  if (process.env.NODE_ENV !== 'test') {
    console.warn('[authService] No AUTH_TOKENS set — using built-in dev tokens. Do not use in production.');
  }
  return buildStore(DEV_TOKENS);
}

// Resolve a bearer token to its principal, or null. Lookup is by token hash
// (constant work per lookup), so there is no per-character comparison to leak.
// Returns a copy so a caller mutating req.user can never corrupt the store's
// shared principal object.
export function resolvePrincipal(userStore, token) {
  if (!token) return null;
  const principal = userStore.get(hashToken(token));
  return principal ? { ...principal } : null;
}
