import { AUTH_TOKEN } from './authToken.js';

// In local dev, Vite's dev-server proxy (see vite.config.js) rewrites this
// relative path to the local server, so the default stays '/api'. In a
// production build, the client and server are typically hosted on
// different origins -- set VITE_API_BASE_URL at build time to the deployed
// server's full URL (e.g. https://storyforge-api.onrender.com/api).
const BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export async function generateBrief({ projectId, roughIdea, medium, client }) {
  const res = await fetch(`${BASE}/brief/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH_TOKEN}` },
    body: JSON.stringify({ projectId, roughIdea, medium, client }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to generate brief');
  return json;
}

export async function getProvenance(projectId) {
  const res = await fetch(`${BASE}/provenance/${projectId}`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to load provenance');
  return json;
}

export async function verifyProvenance(projectId) {
  const res = await fetch(`${BASE}/provenance/${projectId}/verify`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to verify provenance');
  return json;
}

export async function getCertificate(projectId) {
  const res = await fetch(`${BASE}/provenance/${projectId}/certificate`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to load certificate');
  return json;
}

export async function ensureProject({ id, title }) {
  const res = await fetch(`${BASE}/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH_TOKEN}` },
    body: JSON.stringify({ id, title }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to ensure project');
  return json;
}

export async function logProvenanceEvent({ projectId, action, component, metadata, content }) {
  const res = await fetch(`${BASE}/provenance/${projectId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH_TOKEN}` },
    body: JSON.stringify({ action, component, metadata, content }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to log event');
  return json;
}