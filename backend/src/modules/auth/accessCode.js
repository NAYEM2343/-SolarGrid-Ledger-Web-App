import { createHash, timingSafeEqual } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const DEFAULT_SALT = 'solargrid-demo-entry';

export function normalizeAccessCode(value) {
  return String(value ?? '').trim().toUpperCase();
}

/**
 * Derives a deterministic, unique course-demo entry code (SG-XXXXXX) from
 * existing participant identity fields so zero database schema changes are needed.
 * Note: This is a classroom demo gate, not production password authentication.
 */
export function generateAccessCode(participant, salt = process.env.ACCESS_CODE_SALT || DEFAULT_SALT) {
  const id = Number(participant?.id ?? 0);
  const email = String(participant?.email ?? '').trim().toLowerCase();
  const digest = createHash('sha256')
    .update(`${salt}:${id}:${email}`)
    .digest();

  let chars = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    chars += ALPHABET[digest[i] % ALPHABET.length];
  }
  return `SG-${chars}`;
}

export function verifyAccessCode(participant, submittedCode, salt) {
  const normalized = normalizeAccessCode(submittedCode);
  if (!normalized) return false;
  const expected = generateAccessCode(participant, salt);
  const a = Buffer.from(normalized, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
