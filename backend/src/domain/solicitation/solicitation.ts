/**
 * Heures de silence (plan §5.6 étape 5, ENF-ETH-04) : aucune sollicitation
 * marketing envoyée entre 21h et 7h heure locale. Domaine pur : aucune
 * dépendance Nest/Prisma.
 *
 * Le Bénin (Africa/Porto-Novo) est en UTC+1 toute l'année, sans heure d'été :
 * un décalage fixe est donc exact, pas approximatif — inutile d'introduire une
 * dépendance de fuseaux horaires (luxon/date-fns-tz) pour ce seul besoin.
 */

export const SILENCE_START_HOUR = 21;
export const SILENCE_END_HOUR = 7;
export const TZ_UTC_OFFSET_HOURS = 1; // Africa/Porto-Novo

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

/** Heure locale (0–23) de l'instant donné. */
export function localHour(date: Date, utcOffsetHours: number = TZ_UTC_OFFSET_HOURS): number {
  const shifted = new Date(date.getTime() + utcOffsetHours * HOUR_MS);
  return shifted.getUTCHours();
}

/** true si l'instant tombe dans la plage de silence [21h, 7h[ heure locale. */
export function isSilenceHour(date: Date, utcOffsetHours: number = TZ_UTC_OFFSET_HOURS): boolean {
  const hour = localHour(date, utcOffsetHours);
  return hour >= SILENCE_START_HOUR || hour < SILENCE_END_HOUR;
}

/**
 * Prochain 7h heure locale à partir de `date` : le jour même si `date` est
 * déjà avant 7h locale, sinon le lendemain.
 */
export function nextSevenAM(date: Date, utcOffsetHours: number = TZ_UTC_OFFSET_HOURS): Date {
  const shifted = new Date(date.getTime() + utcOffsetHours * HOUR_MS);
  const localMidnightUtcMs = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
  const sameDaySevenLocal = localMidnightUtcMs + SILENCE_END_HOUR * HOUR_MS;
  const candidateUtcMs = sameDaySevenLocal - utcOffsetHours * HOUR_MS;
  const candidate = new Date(candidateUtcMs);
  return candidate > date ? candidate : new Date(candidate.getTime() + DAY_MS);
}

/** Heure d'envoi effective : immédiate, ou reportée à 7h si décidée en silence. */
export function effectiveSendTime(now: Date, utcOffsetHours: number = TZ_UTC_OFFSET_HOURS): Date {
  return isSilenceHour(now, utcOffsetHours) ? nextSevenAM(now, utcOffsetHours) : now;
}
