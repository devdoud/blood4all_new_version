import { randomBytes } from 'crypto';

/**
 * Identifiants UUID v7 (RFC 9562) partout (plan §1) : uniques et triables
 * chronologiquement (48 bits de timestamp en tête). Implémentation locale
 * pour éviter une dépendance ESM-only incompatible avec Jest/CommonJS.
 */
export function newId(): string {
  const bytes = randomBytes(16);
  const ts = BigInt(Date.now());

  // 48 bits de timestamp milliseconde, big-endian
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  bytes[6] = (bytes[6] & 0x0f) | 0x70; // version 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant RFC

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
