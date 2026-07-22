/**
 * Cycle de vie du donneur (Volet 2 §4). Domaine pur : aucune dépendance
 * Nest/Prisma. Symétrique de `domain/reservation-fsm` — un état par situation,
 * calculé plutôt que stocké de façon incrémentale pour rester toujours cohérent
 * avec l'historique réel des dons.
 *
 *   REGISTERED ──1er don COLLECTED──► FIRST_TIME ──2e don en 12 mois──► REGULAR
 *        ▲                                │                                │
 *        │                          (>18 mois sans don)             (>18 mois sans don)
 *        │                                ▼                                ▼
 *        │                            INACTIVE ◄──────────────────────────┘
 *        │                                │ (nouveau don)
 *        └────────────────────────────────┘
 *
 *   N'IMPORTE QUEL ÉTAT ── ajournement temporaire actif ──► PAUSED (réversible)
 *   N'IMPORTE QUEL ÉTAT ── ajournement définitif ──► PERM_DEFERRED (terminal, ENF-ETH)
 */

export type DonorStateCode =
  | 'REGISTERED'
  | 'FIRST_TIME'
  | 'REGULAR'
  | 'PAUSED'
  | 'INACTIVE'
  | 'PERM_DEFERRED';

const INACTIVITY_MONTHS = 18; // Volet 2 §4 : bascule INACTIVE au-delà
const REGULAR_WINDOW_DAYS = 365; // Volet 2 glossaire : « au moins deux dons sur les 12 derniers mois »
const REGULAR_MIN_DONATIONS = 2;
const DAY_MS = 24 * 3600_000;

function monthsBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / (30.44 * DAY_MS); // mois moyen — suffisant pour un seuil de 18 mois
}

/**
 * Calcule l'état courant à partir de l'historique de dons COLLECTED (tous types
 * confondus — la régularité se mesure sur l'acte de don, pas sur sa nature) et
 * de l'ajournement en cours. PERM_DEFERRED est un état **terminal** : une fois
 * posé, il n'est jamais recalculé automatiquement (annexe ENF-ETH, §8.2 : « sort
 * définitivement de toute sollicitation au don »).
 */
export function computeDonorState(input: {
  currentState: DonorStateCode;
  collectedDonationDates: Date[];
  deferredUntil: Date | null;
  asOf?: Date;
}): DonorStateCode {
  if (input.currentState === 'PERM_DEFERRED') {
    return 'PERM_DEFERRED';
  }

  const asOf = input.asOf ?? new Date();

  if (input.deferredUntil && input.deferredUntil > asOf) {
    return 'PAUSED';
  }

  if (input.collectedDonationDates.length === 0) {
    return 'REGISTERED';
  }

  const sorted = [...input.collectedDonationDates].sort((a, b) => a.getTime() - b.getTime());
  const mostRecent = sorted[sorted.length - 1];

  if (monthsBetween(mostRecent, asOf) >= INACTIVITY_MONTHS) {
    return 'INACTIVE';
  }

  const windowStart = new Date(asOf.getTime() - REGULAR_WINDOW_DAYS * DAY_MS);
  const donationsLast12Months = sorted.filter((d) => d >= windowStart && d <= asOf).length;

  return donationsLast12Months >= REGULAR_MIN_DONATIONS ? 'REGULAR' : 'FIRST_TIME';
}
