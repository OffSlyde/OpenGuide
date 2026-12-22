const DEFAULT_TTL_MS = 30 * 60 * 1000;
const encoder = new TextEncoder();

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hashVerificationToken(token) {
  if (typeof token !== "string" || token.length < 32 || token.length > 256) {
    throw new TypeError("Jeton de vérification invalide.");
  }
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function createVerificationToken({ now = Date.now(), ttlMs = DEFAULT_TTL_MS } = {}) {
  if (!Number.isFinite(now) || !Number.isSafeInteger(ttlMs) || ttlMs < 60_000 || ttlMs > 24 * 60 * 60 * 1000) {
    throw new RangeError("Durée de validité du jeton invalide.");
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = base64Url(bytes);
  return {
    token,
    tokenHash: await hashVerificationToken(token),
    expiresAt: new Date(now + ttlMs).toISOString()
  };
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function isVerificationTokenUsable({ token, tokenHash, expiresAt, usedAt = null, now = Date.now() }) {
  if (usedAt || !Number.isFinite(now) || typeof expiresAt !== "string") return false;
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry) || expiry <= now) return false;
  try {
    const candidateHash = await hashVerificationToken(token);
    return constantTimeEqual(candidateHash, tokenHash);
  } catch {
    return false;
  }
}
