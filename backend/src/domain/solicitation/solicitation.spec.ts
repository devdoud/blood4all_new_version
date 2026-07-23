import { effectiveSendTime, isSilenceHour, localHour, nextSevenAM } from './solicitation';

// UTC+1 fixe (Africa/Porto-Novo) : instant UTC = heure locale − 1h.
function utcFor(localHourOfDay: number, minute = 0): Date {
  return new Date(Date.UTC(2026, 6, 20, localHourOfDay - 1, minute));
}

describe('Heures de silence (plan §5.6, ENF-ETH-04)', () => {
  describe('localHour', () => {
    it('convertit un instant UTC en heure locale UTC+1', () => {
      expect(localHour(utcFor(14, 30))).toBe(14);
      expect(localHour(utcFor(0))).toBe(0);
    });
  });

  describe('isSilenceHour — plage [21h, 7h[', () => {
    it.each([
      [20, 59, false],
      [21, 0, true],
      [23, 30, true],
      [0, 0, true],
      [6, 59, true],
      [7, 0, false],
      [12, 0, false],
    ])('%dh%d locale → silence=%s', (h, m, expected) => {
      expect(isSilenceHour(utcFor(h, m))).toBe(expected);
    });
  });

  describe('nextSevenAM', () => {
    it('avant 7h locale → 7h le jour même', () => {
      const at3am = utcFor(3);
      const result = nextSevenAM(at3am);
      expect(localHour(result)).toBe(7);
      expect(result.getUTCDate()).toBe(at3am.getUTCDate());
    });

    it('après 21h locale → 7h le lendemain', () => {
      const at22 = utcFor(22);
      const result = nextSevenAM(at22);
      expect(localHour(result)).toBe(7);
      expect(result.getTime()).toBeGreaterThan(at22.getTime());
      const hoursUntil = (result.getTime() - at22.getTime()) / 3600_000;
      expect(hoursUntil).toBeCloseTo(9, 5); // 22h → 7h = 9h
    });
  });

  describe('effectiveSendTime', () => {
    it('en journée : envoi immédiat (identique à now)', () => {
      const now = utcFor(15);
      expect(effectiveSendTime(now)).toEqual(now);
    });

    it('en silence : reporté à 7h locale, jamais avant', () => {
      const now = utcFor(23);
      const result = effectiveSendTime(now);
      expect(localHour(result)).toBe(7);
      expect(result.getTime()).toBeGreaterThan(now.getTime());
    });
  });
});
