import { createHash, randomBytes, randomInt } from 'crypto';

/** Hash sha256 hexadécimal — utilisé pour stocker refresh tokens et codes de reset. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Jeton opaque aléatoire (refresh token) : 48 octets en base64url. */
export function randomToken(): string {
  return randomBytes(48).toString('base64url');
}

/** Code numérique à 6 chiffres (réinitialisation de mot de passe par email/SMS). */
export function sixDigitCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Code de retrait de secours : 8 caractères Crockford base32, saisissables sans ambiguïté (EF-M4-05). */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function withdrawShortCode(): string {
  const bytes = randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += CROCKFORD[bytes[i] % 32];
  }
  return code;
}
