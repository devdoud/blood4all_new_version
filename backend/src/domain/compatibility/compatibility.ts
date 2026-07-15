/**
 * Compatibilité transfusionnelle ABO/RhD (Volet 1 §6.2, plan §5.1).
 * Domaine pur : aucune dépendance Nest/Prisma. Les codes miroitent les enums Prisma.
 *
 * Règles par produit :
 * - CGR / ST (globules rouges) : matrice classique — O− donneur universel, AB+ receveur universel.
 * - PFC (plasma) : matrice INVERSÉE — AB donneur universel de plasma, O receveur universel.
 *   Le RhD est indifférent pour le plasma ; l'ordre garde néanmoins l'iso-Rh en premier.
 * - CP (plaquettes) : iso-groupe recommandé en premier, puis règles plasma en
 *   compatibilité secondaire (marquée `secondary: true`).
 *
 * La décision transfusionnelle finale relève toujours du médecin et des contrôles
 * pré-transfusionnels de la banque — l'application ordonne, elle ne prescrit pas.
 */

export const BLOOD_GROUPS = [
  'A_POS',
  'A_NEG',
  'B_POS',
  'B_NEG',
  'O_POS',
  'O_NEG',
  'AB_POS',
  'AB_NEG',
] as const;
export type BloodGroupCode = (typeof BLOOD_GROUPS)[number];

export const PRODUCT_TYPES = ['CGR', 'PFC', 'CP', 'ST'] as const;
export type ProductTypeCode = (typeof PRODUCT_TYPES)[number];

export interface CompatibleGroup {
  group: BloodGroupCode;
  /** Groupe strictement identique à celui du patient. */
  iso: boolean;
  /** CP uniquement : compatibilité de repli, non iso-groupe. */
  secondary: boolean;
}

/** Matrice globules rouges — receveur → poches compatibles, iso d'abord puis du plus proche au plus rare. */
const RED_CELL: Record<BloodGroupCode, BloodGroupCode[]> = {
  O_NEG: ['O_NEG'],
  O_POS: ['O_POS', 'O_NEG'],
  A_NEG: ['A_NEG', 'O_NEG'],
  A_POS: ['A_POS', 'A_NEG', 'O_POS', 'O_NEG'],
  B_NEG: ['B_NEG', 'O_NEG'],
  B_POS: ['B_POS', 'B_NEG', 'O_POS', 'O_NEG'],
  AB_NEG: ['AB_NEG', 'A_NEG', 'B_NEG', 'O_NEG'],
  AB_POS: ['AB_POS', 'AB_NEG', 'A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'O_POS', 'O_NEG'],
};

/** Matrice plasma (inversée) — receveur → plasmas compatibles (donneur sans anticorps contre le receveur). */
const PLASMA: Record<BloodGroupCode, BloodGroupCode[]> = {
  O_POS: ['O_POS', 'O_NEG', 'A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG'],
  O_NEG: ['O_NEG', 'O_POS', 'A_NEG', 'A_POS', 'B_NEG', 'B_POS', 'AB_NEG', 'AB_POS'],
  A_POS: ['A_POS', 'A_NEG', 'AB_POS', 'AB_NEG'],
  A_NEG: ['A_NEG', 'A_POS', 'AB_NEG', 'AB_POS'],
  B_POS: ['B_POS', 'B_NEG', 'AB_POS', 'AB_NEG'],
  B_NEG: ['B_NEG', 'B_POS', 'AB_NEG', 'AB_POS'],
  AB_POS: ['AB_POS', 'AB_NEG'],
  AB_NEG: ['AB_NEG', 'AB_POS'],
};

function assertKnown(recipient: BloodGroupCode, product: ProductTypeCode): void {
  if (!BLOOD_GROUPS.includes(recipient)) {
    throw new Error(`Groupe sanguin inconnu: ${String(recipient)}`);
  }
  if (!PRODUCT_TYPES.includes(product)) {
    throw new Error(`Type de produit inconnu: ${String(product)}`);
  }
}

/** Groupes de poche compatibles pour un receveur, ordonnés (iso-groupe en premier). */
export function compatibleGroups(
  recipient: BloodGroupCode,
  product: ProductTypeCode,
): BloodGroupCode[] {
  return compatibleGroupsDetailed(recipient, product).map((entry) => entry.group);
}

/** Version détaillée : marque l'iso-groupe et, pour les CP, la compatibilité secondaire. */
export function compatibleGroupsDetailed(
  recipient: BloodGroupCode,
  product: ProductTypeCode,
): CompatibleGroup[] {
  assertKnown(recipient, product);

  switch (product) {
    case 'CGR':
    case 'ST':
      return RED_CELL[recipient].map((group) => ({
        group,
        iso: group === recipient,
        secondary: false,
      }));
    case 'PFC':
      return PLASMA[recipient].map((group) => ({
        group,
        iso: group === recipient,
        secondary: false,
      }));
    case 'CP': {
      const fallback = PLASMA[recipient]
        .filter((group) => group !== recipient)
        .map((group) => ({ group, iso: false, secondary: true }));
      return [{ group: recipient, iso: true, secondary: false }, ...fallback];
    }
  }
}
