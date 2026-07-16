import { AUTH_TOKEN } from './authToken.js';

const BASE = '/api';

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
