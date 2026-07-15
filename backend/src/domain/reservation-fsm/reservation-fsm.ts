/**
 * Machine à états de la réservation (plan §5.4, Volet 1 §6.3).
 * Domaine pur : la table des transitions est la seule source de vérité ;
 * les effets (stock, QR, notifications) sont exécutés par le service.
 *
 *   PENDING ── CONFIRM ──► CONFIRMED ── WITHDRAW ──► WITHDRAWN
 *      │ ├────── REFUSE ──► REFUSED        │
 *      │ ├────── CANCEL ──► CANCELLED ◄────┤ (CANCEL)
 *      │ └────── EXPIRE ──► EXPIRED  ◄─────┘ (EXPIRE)
 */

export const RESERVATION_STATES = [
  'PENDING',
  'CONFIRMED',
  'WITHDRAWN',
  'EXPIRED',
  'CANCELLED',
  'REFUSED',
] as const;
export type ReservationState = (typeof RESERVATION_STATES)[number];

export const RESERVATION_ACTIONS = ['CONFIRM', 'REFUSE', 'CANCEL', 'EXPIRE', 'WITHDRAW'] as const;
export type ReservationAction = (typeof RESERVATION_ACTIONS)[number];

const TRANSITIONS: Record<
  ReservationState,
  Partial<Record<ReservationAction, ReservationState>>
> = {
  PENDING: {
    CONFIRM: 'CONFIRMED',
    REFUSE: 'REFUSED',
    CANCEL: 'CANCELLED',
    EXPIRE: 'EXPIRED',
  },
  CONFIRMED: {
    WITHDRAW: 'WITHDRAWN',
    CANCEL: 'CANCELLED',
    EXPIRE: 'EXPIRED',
  },
  WITHDRAWN: {},
  EXPIRED: {},
  CANCELLED: {},
  REFUSED: {},
};

/** État suivant, ou null si la transition est interdite. */
export function nextState(
  current: ReservationState,
  action: ReservationAction,
): ReservationState | null {
  return TRANSITIONS[current][action] ?? null;
}

/** Un état terminal ne peut plus évoluer ; son QR est définitivement invalide (§6.3). */
export function isTerminal(state: ReservationState): boolean {
  return Object.keys(TRANSITIONS[state]).length === 0;
}

/** États qui immobilisent le stock disponible (Volet 1 §6.4). */
export const STOCK_HOLDING_STATES: ReservationState[] = ['PENDING', 'CONFIRMED'];
