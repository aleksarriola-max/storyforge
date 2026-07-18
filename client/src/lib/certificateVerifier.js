function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function canonicalize(event) {
  return [
    event.id, event.projectId, event.timestamp, event.actorType,
    event.actorId ?? '', event.action, event.component ?? '',
    stableStringify(event.metadata ?? {}),
  ].join('\n');
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeEntryHash(event, prevHash) {
  return sha256Hex((prevHash ?? '') + '\n' + canonicalize(event));
}

async function walkChain(events) {
  let expectedPrev = null;
  for (const event of events) {
    if (event.prevHash !== expectedPrev) {
      return { valid: false, length: events.length, brokenAt: event.id };
    }
    if ((await computeEntryHash(event, event.prevHash)) !== event.entryHash) {
      return { valid: false, length: events.length, brokenAt: event.id };
    }
    expectedPrev = event.entryHash;
  }
  return { valid: true, length: events.length, brokenAt: null };
}

function pemToArrayBuffer(pem) {
  const base64 = pem
    .replace(/-----BEGIN PUBLIC KEY-----/, '')
    .replace(/-----END PUBLIC KEY-----/, '')
    .replace(/\s+/g, '');
  return base64ToArrayBuffer(base64);
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function verifySignature(head, signatureB64, publicKeyPem) {
  try {
    const keyData = pemToArrayBuffer(publicKeyPem);
    const key = await crypto.subtle.importKey('spki', keyData, 'Ed25519', true, ['verify']);
    const sigBytes = base64ToArrayBuffer(signatureB64);
    const dataBytes = new TextEncoder().encode(String(head));
    return await crypto.subtle.verify('Ed25519', key, sigBytes, dataBytes);
  } catch {
    return false;
  }
}

// Verify a self-contained provenance certificate ENTIRELY in the browser --
// no network calls, no server involved. Mirrors
// server/services/verifyCertificate.js's logic exactly, so a certificate the
// server considers valid verifies identically here.
export async function verifyCertificateInBrowser(certificate) {
  if (!certificate || !Array.isArray(certificate.events) || certificate.algorithm !== 'ed25519') {
    return { valid: false, chainValid: false, signatureValid: false, brokenAt: null };
  }
  const chain = await walkChain(certificate.events);
  const head = certificate.events.length
    ? certificate.events[certificate.events.length - 1].entryHash
    : 'EMPTY';
  const signatureValid = await verifySignature(head, certificate.signature, certificate.publicKey);
  return {
    valid: chain.valid && signatureValid,
    chainValid: chain.valid,
    signatureValid,
    brokenAt: chain.brokenAt,
  };
}