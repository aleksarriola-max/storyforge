import { resolvePrincipal } from '../services/authService.js';

// Express middleware factory. Rejects requests without a valid Bearer token
// (401); on success attaches the resolved principal as req.user. This gives
// writes an authenticated author — attribution to the token holder, not proof
// of the holder's real-world identity.
export function makeRequireAuth(userStore) {
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const match = /^Bearer (.+)$/i.exec(header);
    const principal = match && resolvePrincipal(userStore, match[1]);
    if (!principal) {
      return res.status(401).json({ error: 'authentication required' });
    }
    req.user = principal;
    next();
  };
}
