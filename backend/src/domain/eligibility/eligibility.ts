/**
 * Éligibilité au don (plan §5.9, Volet 2 §8.1). Domaine pur : aucune dépendance
 * Nest/Prisma. Les constantes (délai minimal, plafonds annuels) sont injectées
 * depuis le référentiel administrable `EligibilityConfig` (EF-M8-04) — jamais
 * codées en dur ici.
 */

export type DonationKindCode = 'WHOLE_BLOOD' | 'PLASMA' | 'PLATELETS';
export type Sex = 'M' | 'F';

export interface EligibilityConfigInput {
  minIntervalDays: number;
  maxPerYearFemale: number;
  maxPerYearMale: number;
}

export interface PastDonation {
  date: Date;
  kind: DonationKindCode;
}

const DAY_MS = 24 * 3600_000;
const YEAR_MS = 365 * DAY_MS;

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/**
 * Prochaine date d'éligibilité pour un donneur, pour une nature de don donnée.
 *
 * Règle (Volet 2 §8.1) : délai minimal depuis le dernier don du même type ;
 * si le plafond annuel est atteint dans la fenêtre glissante de 365 jours qui
 * précède la date obtenue par le délai minimal, l'éligibilité est reportée à
 * la date où le don le plus ancien de cette fenêtre en sort (soit un an après
 * lui) — c'est la place qui se libère, pas un décompte figé.
 *
 * Aucun historique de don du type demandé → éligible immédiatement (`asOf`).
 * Sexe absent (donnée non déclarée) → plafond le plus prudent (féminin) appliqué.
 */
export function nextEligibleDate(input: {
  kind: DonationKindCode;
  sex: Sex | null;
  pastDonations: PastDonation[]; // historique complet du donneur, tous types confondus
  config: EligibilityConfigInput;
  asOf?: Date;
}): Date {
  const asOf = input.asOf ?? new Date();
  const sameKind = input.pastDonations
    .filter((d) => d.kind === input.kind)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  if (sameKind.length === 0) {
    return asOf;
  }

  const last = sameKind[sameKind.length - 1];
  const intervalDate = addDays(last.date, input.config.minIntervalDays);

  const cap =
    input.sex === 'M' ? input.config.maxPerYearMale : input.config.maxPerYearFemale;
  const windowStart = new Date(intervalDate.getTime() - YEAR_MS);
  const inWindow = sameKind.filter((d) => d.date >= windowStart && d.date <= intervalDate);

  if (inWindow.length < cap) {
    return intervalDate;
  }

  const oldestInWindow = inWindow[0]; // trié ascendant
  const capReleaseDate = new Date(oldestInWindow.date.getTime() + YEAR_MS);
  return capReleaseDate > intervalDate ? capReleaseDate : intervalDate;
}

/**
 * Date d'éligibilité effective : un ajournement temporaire en cours REMPLACE
 * le calcul par délai/plafond (plan §5.9 : « deferredUntil remplace le calcul »).
 */
export function effectiveEligibleAt(
  computed: Date | null,
  deferredUntil: Date | null,
  asOf: Date = new Date(),
): Date | null {
  if (deferredUntil && deferredUntil > asOf) {
    return deferredUntil;
  }
  return computed;
}

export function canDonateNow(effective: Date | null, asOf: Date = new Date()): boolean {
  return effective === null || effective <= asOf;
}
