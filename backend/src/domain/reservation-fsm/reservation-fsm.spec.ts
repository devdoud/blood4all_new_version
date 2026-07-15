import {
  isTerminal,
  nextState,
  RESERVATION_ACTIONS,
  RESERVATION_STATES,
  ReservationAction,
  ReservationState,
} from './reservation-fsm';

describe('Machine à états réservation (plan §5.4)', () => {
  const VALID: [ReservationState, ReservationAction, ReservationState][] = [
    ['PENDING', 'CONFIRM', 'CONFIRMED'],
    ['PENDING', 'REFUSE', 'REFUSED'],
    ['PENDING', 'CANCEL', 'CANCELLED'],
    ['PENDING', 'EXPIRE', 'EXPIRED'],
    ['CONFIRMED', 'WITHDRAW', 'WITHDRAWN'],
    ['CONFIRMED', 'CANCEL', 'CANCELLED'],
    ['CONFIRMED', 'EXPIRE', 'EXPIRED'],
  ];

  it.each(VALID)('%s + %s → %s', (from, action, to) => {
    expect(nextState(from, action)).toBe(to);
  });

  it('rejette exhaustivement toutes les autres combinaisons (états × actions)', () => {
    const validSet = new Set(VALID.map(([from, action]) => `${from}:${action}`));
    for (const state of RESERVATION_STATES) {
      for (const action of RESERVATION_ACTIONS) {
        if (!validSet.has(`${state}:${action}`)) {
          expect(nextState(state, action)).toBeNull();
        }
      }
    }
  });

  it('un retrait direct depuis PENDING est impossible (la banque doit confirmer d’abord)', () => {
    expect(nextState('PENDING', 'WITHDRAW')).toBeNull();
  });

  it('les états terminaux sont figés — le QR devient définitivement invalide (§6.3)', () => {
    for (const state of ['WITHDRAWN', 'EXPIRED', 'CANCELLED', 'REFUSED'] as const) {
      expect(isTerminal(state)).toBe(true);
      for (const action of RESERVATION_ACTIONS) {
        expect(nextState(state, action)).toBeNull();
      }
    }
    expect(isTerminal('PENDING')).toBe(false);
    expect(isTerminal('CONFIRMED')).toBe(false);
  });
});
