import {
  BLOOD_GROUPS,
  BloodGroupCode,
  compatibleGroups,
  compatibleGroupsDetailed,
} from './compatibility';

describe('Compatibilité ABO/RhD (Volet 1 §6.2)', () => {
  describe('CGR — matrice globules rouges complète (8 receveurs)', () => {
    const expected: Record<BloodGroupCode, BloodGroupCode[]> = {
      O_NEG: ['O_NEG'],
      O_POS: ['O_POS', 'O_NEG'],
      A_NEG: ['A_NEG', 'O_NEG'],
      A_POS: ['A_POS', 'A_NEG', 'O_POS', 'O_NEG'],
      B_NEG: ['B_NEG', 'O_NEG'],
      B_POS: ['B_POS', 'B_NEG', 'O_POS', 'O_NEG'],
      AB_NEG: ['AB_NEG', 'A_NEG', 'B_NEG', 'O_NEG'],
      AB_POS: ['AB_POS', 'AB_NEG', 'A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'O_POS', 'O_NEG'],
    };

    it.each(BLOOD_GROUPS.map((g) => [g] as const))('receveur %s', (recipient) => {
      expect(compatibleGroups(recipient, 'CGR')).toEqual(expected[recipient]);
    });

    it('ST suit exactement la même matrice que CGR', () => {
      for (const recipient of BLOOD_GROUPS) {
        expect(compatibleGroups(recipient, 'ST')).toEqual(compatibleGroups(recipient, 'CGR'));
      }
    });

    it('propriété : O− est compatible avec tous les receveurs', () => {
      for (const recipient of BLOOD_GROUPS) {
        expect(compatibleGroups(recipient, 'CGR')).toContain('O_NEG');
      }
    });

    it('propriété : AB+ reçoit les 8 groupes ; O− ne reçoit que O−', () => {
      expect(compatibleGroups('AB_POS', 'CGR')).toHaveLength(8);
      expect(compatibleGroups('O_NEG', 'CGR')).toEqual(['O_NEG']);
    });

    it('contre-exemples : jamais de A vers O, jamais de RhD+ vers RhD−', () => {
      expect(compatibleGroups('O_POS', 'CGR')).not.toContain('A_POS');
      expect(compatibleGroups('A_NEG', 'CGR')).not.toContain('A_POS');
      expect(compatibleGroups('B_NEG', 'CGR')).not.toContain('O_POS');
    });
  });

  describe('PFC — matrice plasma inversée (8 receveurs)', () => {
    it('AB est donneur universel de plasma : présent pour tous les receveurs', () => {
      for (const recipient of BLOOD_GROUPS) {
        const groups = compatibleGroups(recipient, 'PFC');
        expect(groups).toContain('AB_POS');
        expect(groups).toContain('AB_NEG');
      }
    });

    it('O est receveur universel de plasma (8 groupes) ; AB ne reçoit que AB', () => {
      expect(compatibleGroups('O_POS', 'PFC')).toHaveLength(8);
      expect(compatibleGroups('O_NEG', 'PFC')).toHaveLength(8);
      expect(compatibleGroups('AB_NEG', 'PFC')).toEqual(['AB_NEG', 'AB_POS']);
      expect(compatibleGroups('AB_POS', 'PFC')).toEqual(['AB_POS', 'AB_NEG']);
    });

    it('inversion vérifiée : le plasma O ne va qu’aux receveurs O', () => {
      expect(compatibleGroups('A_POS', 'PFC')).not.toContain('O_POS');
      expect(compatibleGroups('B_NEG', 'PFC')).not.toContain('O_NEG');
      expect(compatibleGroups('A_POS', 'PFC')).toEqual(['A_POS', 'A_NEG', 'AB_POS', 'AB_NEG']);
    });
  });

  describe('CP — iso-groupe d’abord, repli plasma en secondaire', () => {
    it('l’iso-groupe est premier et non-secondaire ; le reste est marqué secondary', () => {
      const detailed = compatibleGroupsDetailed('A_POS', 'CP');
      expect(detailed[0]).toEqual({ group: 'A_POS', iso: true, secondary: false });
      for (const entry of detailed.slice(1)) {
        expect(entry.secondary).toBe(true);
        expect(entry.iso).toBe(false);
      }
      expect(detailed.map((entry) => entry.group)).toEqual(['A_POS', 'A_NEG', 'AB_POS', 'AB_NEG']);
    });
  });

  describe('Invariants transverses', () => {
    it('l’iso-groupe est toujours en première position, sans doublon', () => {
      for (const recipient of BLOOD_GROUPS) {
        for (const product of ['CGR', 'PFC', 'CP', 'ST'] as const) {
          const groups = compatibleGroups(recipient, product);
          expect(groups[0]).toBe(recipient);
          expect(new Set(groups).size).toBe(groups.length);
        }
      }
    });

    it('le flag iso de la version détaillée est exact', () => {
      for (const recipient of BLOOD_GROUPS) {
        for (const entry of compatibleGroupsDetailed(recipient, 'CGR')) {
          expect(entry.iso).toBe(entry.group === recipient);
        }
      }
    });

    it('rejette les entrées inconnues', () => {
      expect(() => compatibleGroups('X_POS' as BloodGroupCode, 'CGR')).toThrow(/inconnu/);
      expect(() => compatibleGroups('A_POS', 'XXX' as never)).toThrow(/inconnu/);
    });
  });
});
