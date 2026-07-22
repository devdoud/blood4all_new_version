import { computeDonorState, DonorStateCode } from './donor-lifecycle';

const DAY = 24 * 3600_000;
const now = new Date('2026-07-16T00:00:00Z');
function daysAgo(n: number): Date {
  return new Date(now.getTime() - n * DAY);
}
function monthsAgo(n: number): Date {
  return new Date(now.getTime() - n * 30.44 * DAY);
}

describe('computeDonorState — cycle de vie du donneur (Volet 2 §4)', () => {
  function state(overrides: {
    currentState?: DonorStateCode;
    dates?: Date[];
    deferredUntil?: Date | null;
  }): DonorStateCode {
    return computeDonorState({
      currentState: overrides.currentState ?? 'REGISTERED',
      collectedDonationDates: overrides.dates ?? [],
      deferredUntil: overrides.deferredUntil ?? null,
      asOf: now,
    });
  }

  it('aucun don → REGISTERED', () => {
    expect(state({})).toBe('REGISTERED');
  });

  it('un seul don récent → FIRST_TIME', () => {
    expect(state({ dates: [daysAgo(10)] })).toBe('FIRST_TIME');
  });

  it('deux dons dans les 12 derniers mois → REGULAR (définition du glossaire Volet 2)', () => {
    expect(state({ dates: [daysAgo(300), daysAgo(10)] })).toBe('REGULAR');
  });

  it('deux dons mais espacés de plus de 12 mois → FIRST_TIME (un seul dans la fenêtre)', () => {
    expect(state({ dates: [monthsAgo(20), daysAgo(10)] })).toBe('FIRST_TIME');
  });

  it('dernier don il y a ≥ 18 mois → INACTIVE, même avec un historique régulier', () => {
    expect(state({ dates: [monthsAgo(30), monthsAgo(19)] })).toBe('INACTIVE');
  });

  it('dernier don à 17 mois (sous le seuil) → pas encore INACTIVE', () => {
    expect(state({ dates: [monthsAgo(17)] })).toBe('FIRST_TIME');
  });

  it('un ajournement temporaire futur prime sur l’historique de dons → PAUSED', () => {
    expect(
      state({ dates: [daysAgo(10), daysAgo(300)], deferredUntil: daysAgo(-30) }),
    ).toBe('PAUSED'); // daysAgo(-30) = dans 30 jours
  });

  it('un ajournement temporaire déjà passé n’a plus d’effet', () => {
    expect(state({ dates: [daysAgo(10)], deferredUntil: daysAgo(1) })).toBe('FIRST_TIME');
  });

  it('PERM_DEFERRED est un état terminal : jamais recalculé, quel que soit l’historique', () => {
    expect(
      state({ currentState: 'PERM_DEFERRED', dates: [daysAgo(1)], deferredUntil: null }),
    ).toBe('PERM_DEFERRED');
    expect(state({ currentState: 'PERM_DEFERRED', dates: [] })).toBe('PERM_DEFERRED');
  });

  it('un nouveau don après une longue inactivité relance le cycle en FIRST_TIME/REGULAR', () => {
    // Le donneur redevient actif dès qu'un don récent existe, peu importe l'état précédent.
    expect(state({ currentState: 'INACTIVE', dates: [monthsAgo(30), daysAgo(5)] })).toBe(
      'FIRST_TIME',
    );
  });
});
