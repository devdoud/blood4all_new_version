import {
  canDonateNow,
  effectiveEligibleAt,
  nextEligibleDate,
  PastDonation,
} from './eligibility';

const DAY = 24 * 3600_000;
function daysAgo(n: number, from: Date): Date {
  return new Date(from.getTime() - n * DAY);
}
function daysAfter(n: number, from: Date): Date {
  return new Date(from.getTime() + n * DAY);
}

// Référentiel WHOLE_BLOOD tel que seedé en migration (Volet 2 §8.1) : 56 j, 4/an F, 6/an M.
const WHOLE_BLOOD_CONFIG = { minIntervalDays: 56, maxPerYearFemale: 4, maxPerYearMale: 6 };

describe('nextEligibleDate — sang total (Volet 2 §8.1)', () => {
  const now = new Date('2026-07-16T00:00:00Z');

  it('aucun don antérieur du même type → éligible immédiatement', () => {
    const result = nextEligibleDate({
      kind: 'WHOLE_BLOOD',
      sex: 'F',
      pastDonations: [],
      config: WHOLE_BLOOD_CONFIG,
      asOf: now,
    });
    expect(result).toEqual(now);
  });

  it('un seul don récent → dernier don + 56 jours, plafond non atteint', () => {
    const lastDonation = daysAgo(10, now);
    const result = nextEligibleDate({
      kind: 'WHOLE_BLOOD',
      sex: 'F',
      pastDonations: [{ date: lastDonation, kind: 'WHOLE_BLOOD' }],
      config: WHOLE_BLOOD_CONFIG,
      asOf: now,
    });
    expect(result).toEqual(daysAfter(56, lastDonation));
  });

  it('ignore les dons d’un autre type (PLASMA n’affecte pas WHOLE_BLOOD)', () => {
    const result = nextEligibleDate({
      kind: 'WHOLE_BLOOD',
      sex: 'F',
      pastDonations: [{ date: daysAgo(1, now), kind: 'PLASMA' }],
      config: WHOLE_BLOOD_CONFIG,
      asOf: now,
    });
    expect(result).toEqual(now); // aucun don WHOLE_BLOOD → éligible tout de suite
  });

  describe('plafond annuel — femme (4/an)', () => {
    it('3 dons dans les 365 jours précédant l’échéance → sous le plafond, date = intervalle simple', () => {
      const donations: PastDonation[] = [
        { date: daysAgo(300, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(200, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(10, now), kind: 'WHOLE_BLOOD' }, // le plus récent
      ];
      const result = nextEligibleDate({
        kind: 'WHOLE_BLOOD',
        sex: 'F',
        pastDonations: donations,
        config: WHOLE_BLOOD_CONFIG,
        asOf: now,
      });
      expect(result).toEqual(daysAfter(56, donations[2].date));
    });

    it('4 dons dans la fenêtre glissante → plafond atteint, report à l’anniversaire du plus ancien', () => {
      // 4 dons resserrés sur ~300 jours : à l'échéance de l'intervalle (+46j), le plus
      // ancien est encore dans la fenêtre de 365j, donc son anniversaire (+365j après lui)
      // tombe APRÈS l'échéance de l'intervalle → c'est lui qui devient contraignant.
      const oldest = daysAgo(300, now);
      const donations: PastDonation[] = [
        { date: oldest, kind: 'WHOLE_BLOOD' },
        { date: daysAgo(200, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(100, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(10, now), kind: 'WHOLE_BLOOD' }, // le plus récent → intervalDate = +46j
      ];
      const result = nextEligibleDate({
        kind: 'WHOLE_BLOOD',
        sex: 'F',
        pastDonations: donations,
        config: WHOLE_BLOOD_CONFIG,
        asOf: now,
      });
      // intervalDate (dernier + 56j) est dans 46 jours ; le plafond force à attendre
      // que le plus ancien sorte de la fenêtre (oldest + 365j), ce qui est plus tard.
      const capRelease = daysAfter(365, oldest);
      expect(capRelease.getTime()).toBeGreaterThan(daysAfter(56, donations[3].date).getTime());
      expect(result).toEqual(capRelease);
    });

    it('un don juste hors fenêtre (> 365 j avant l’échéance) ne compte plus dans le plafond', () => {
      const donations: PastDonation[] = [
        { date: daysAgo(400, now), kind: 'WHOLE_BLOOD' }, // hors fenêtre au moment de l'intervalle
        { date: daysAgo(250, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(150, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(10, now), kind: 'WHOLE_BLOOD' },
      ];
      const result = nextEligibleDate({
        kind: 'WHOLE_BLOOD',
        sex: 'F',
        pastDonations: donations,
        config: WHOLE_BLOOD_CONFIG,
        asOf: now,
      });
      // Seuls 3 dons restent dans la fenêtre glissante → sous le plafond de 4
      expect(result).toEqual(daysAfter(56, donations[3].date));
    });
  });

  describe('plafond annuel — homme (6/an) : le même historique n’atteint pas le plafond masculin', () => {
    it('4 dons dans la fenêtre → sous le plafond de 6, aucun report', () => {
      const donations: PastDonation[] = [
        { date: daysAgo(340, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(250, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(150, now), kind: 'WHOLE_BLOOD' },
        { date: daysAgo(10, now), kind: 'WHOLE_BLOOD' },
      ];
      const result = nextEligibleDate({
        kind: 'WHOLE_BLOOD',
        sex: 'M',
        pastDonations: donations,
        config: WHOLE_BLOOD_CONFIG,
        asOf: now,
      });
      expect(result).toEqual(daysAfter(56, donations[3].date));
    });
  });

  it('sexe non déclaré (null) → applique le plafond le plus prudent (féminin)', () => {
    const oldest = daysAgo(340, now);
    const donations: PastDonation[] = [
      { date: oldest, kind: 'WHOLE_BLOOD' },
      { date: daysAgo(250, now), kind: 'WHOLE_BLOOD' },
      { date: daysAgo(150, now), kind: 'WHOLE_BLOOD' },
      { date: daysAgo(10, now), kind: 'WHOLE_BLOOD' },
    ];
    const resultUnknown = nextEligibleDate({
      kind: 'WHOLE_BLOOD',
      sex: null,
      pastDonations: donations,
      config: WHOLE_BLOOD_CONFIG,
      asOf: now,
    });
    const resultFemale = nextEligibleDate({
      kind: 'WHOLE_BLOOD',
      sex: 'F',
      pastDonations: donations,
      config: WHOLE_BLOOD_CONFIG,
      asOf: now,
    });
    expect(resultUnknown).toEqual(resultFemale);
  });
});

describe('effectiveEligibleAt — l’ajournement temporaire remplace le calcul', () => {
  const now = new Date('2026-07-16T00:00:00Z');

  it('deferredUntil futur remplace la date calculée, même si celle-ci est plus proche', () => {
    const computed = daysAfter(5, now);
    const deferred = daysAfter(90, now);
    expect(effectiveEligibleAt(computed, deferred, now)).toEqual(deferred);
  });

  it('deferredUntil passé est ignoré : la date calculée s’applique', () => {
    const computed = daysAfter(5, now);
    const deferred = daysAgo(1, now);
    expect(effectiveEligibleAt(computed, deferred, now)).toEqual(computed);
  });

  it('sans ajournement, la date calculée passe telle quelle (y compris null)', () => {
    expect(effectiveEligibleAt(null, null, now)).toBeNull();
    const computed = daysAfter(5, now);
    expect(effectiveEligibleAt(computed, null, now)).toEqual(computed);
  });
});

describe('canDonateNow', () => {
  const now = new Date('2026-07-16T00:00:00Z');

  it('null (jamais donné ou aucune contrainte) → éligible', () => {
    expect(canDonateNow(null, now)).toBe(true);
  });

  it('date passée ou égale à maintenant → éligible', () => {
    expect(canDonateNow(daysAgo(1, now), now)).toBe(true);
    expect(canDonateNow(now, now)).toBe(true);
  });

  it('date future → non éligible', () => {
    expect(canDonateNow(daysAfter(1, now), now)).toBe(false);
  });
});
