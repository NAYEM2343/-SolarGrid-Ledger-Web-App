import crypto from 'node:crypto';

const DEFAULT_TTL_SECONDS = 8 * 60 * 60; // 8 hours
const DEV_FALLBACK_SECRET = 'solargrid-dev-session-secret-change-in-production';

function b64urlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function b64urlDecode(input) {
  return Buffer.from(String(input), 'base64url').toString('utf8');
}

function signPayload(payloadB64, secret) {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function resolveSessionSecret(secret) {
  if (typeof secret === 'string' && secret.trim().length > 0) return secret.trim();
  return DEV_FALLBACK_SECRET;
}

/** Issues an HMAC-SHA256 signed expiring session token: <base64url(payload)>.<base64url(sig)>. */
export function issueSessionToken(
  participant,
  {
    secret,
    ttlSeconds = DEFAULT_TTL_SECONDS,
    nowMs = Date.now(),
  } = {},
) {
  const key = resolveSessionSecret(secret);
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + Math.max(60, Math.floor(Number(ttlSeconds) || DEFAULT_TTL_SECONDS));
  const payload = {
    sub: Number(participant.id),
    role: String(participant.role),
    zoneId: participant.zoneId ?? null,
    iat,
    exp,
  };
  const payloadB64 = b64urlEncode(JSON.stringify(payload));
  const sig = signPayload(payloadB64, key);
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    payload,
  };
}

/** Verifies signature (constant-time) and expiration. Returns { ok, payload } or { ok: false, code }. */
export function verifySessionToken(rawToken, { secret, nowMs = Date.now() } = {}) {
  if (typeof rawToken !== 'string' || !rawToken) {
    return { ok: false, code: 'TOKEN_MISSING' };
  }
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, code: 'TOKEN_INVALID' };
  }
  const [payloadB64, sigB64] = parts;
  const key = resolveSessionSecret(secret);
  const expectedB64 = signPayload(payloadB64, key);

  const a = Buffer.from(sigB64, 'utf8');
  const b = Buffer.from(expectedB64, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, code: 'TOKEN_INVALID' };
  }

  let payload;
  try {
    payload = JSON.parse(b64urlDecode(payloadB64));
  } catch {
    return { ok: false, code: 'TOKEN_INVALID' };
  }

  if (!payload || !Number.isInteger(Number(payload.sub)) || Number(payload.sub) <= 0) {
    return { ok: false, code: 'TOKEN_INVALID' };
  }
  if (!Number.isFinite(Number(payload.exp)) || Number(payload.exp) * 1000 <= nowMs) {
    return { ok: false, code: 'TOKEN_EXPIRED' };
  }

  return { ok: true, payload };
}
