// Dev stand-in for the logged-in user's bearer token. In a real deployment this
// would come from a login flow; for this slice it is a fixed dev token that
// matches the server's built-in DEV_TOKENS (Ana Reyes). It attributes writes to
// that user — it is not proof of identity.
export const AUTH_TOKEN = 'dev-token-ana';
