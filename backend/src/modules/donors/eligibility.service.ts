import { Injectable } from '@nestjs/common';
import { DonationOutcome, DonationKind, DonorProfile } from '@prisma/client';
import {
  canDonateNow,
  effectiveEligibleAt,
  nextEligibleDate,
  Sex,
} from '../../domain/eligibility/eligibility';
import { computeDonorState } from '../../domain/donor-lifecycle/donor-lifecycle';
import { PrismaService } from '../../prisma/prisma.service';

export interface EligibilityView {
  state: DonorProfile['state'];
  nextEligibleAt: Date | null; // date calculée (don de sang total — EF-M7-03)
  deferredUntil: Date | null;
  effectiveEligibleAt: Date | null; // ce qui prime réellement (ajournement ou calcul)
  canDonateNow: boolean;
}

const PRIMARY_KIND: DonationKind = 'WHOLE_BLOOD'; // le seul affiché en accueil donneur (EF-M7-03)

/**
 * Recalcule et persiste l'éligibilité d'un donneur après tout événement qui la
 * modifie (don enregistré, ajournement) et l'expose en lecture (EF-M7-03).
 * `nextEligibleAt` porte l'éligibilité au don de **sang total**, seul type
 * affiché à l'accueil donneur — le don en aphérèse (plasma/plaquettes) se
 * calcule à la demande via la même fonction de domaine mais n'est pas
 * persisté séparément dans ce MVP (décision consignée dans DECISIONS.md).
 */
@Injectable()
export class EligibilityService {
  constructor(private readonly prisma: PrismaService) {}

  async recompute(donorId: string, asOf: Date = new Date()): Promise<DonorProfile> {
    const donor = await this.prisma.donorProfile.findUniqueOrThrow({ where: { id: donorId } });

    if (donor.state === 'PERM_DEFERRED') {
      return donor; // état terminal — jamais recalculé (Volet 2 §8.2)
    }

    const [wholeBloodDonations, allCollected, config] = await Promise.all([
      this.prisma.donation.findMany({
        where: { donorId, outcome: DonationOutcome.COLLECTED, kind: PRIMARY_KIND },
        select: { donatedAt: true },
      }),
      this.prisma.donation.findMany({
        where: { donorId, outcome: DonationOutcome.COLLECTED },
        select: { donatedAt: true },
      }),
      this.prisma.eligibilityConfig.findUniqueOrThrow({ where: { kind: PRIMARY_KIND } }),
    ]);

    const nextEligibleAt = nextEligibleDate({
      kind: PRIMARY_KIND,
      sex: donor.sex as Sex | null,
      pastDonations: wholeBloodDonations.map((d) => ({ date: d.donatedAt, kind: PRIMARY_KIND })),
      config,
      asOf,
    });

    const state = computeDonorState({
      currentState: donor.state,
      collectedDonationDates: allCollected.map((d) => d.donatedAt),
      deferredUntil: donor.deferredUntil,
      asOf,
    });

    return this.prisma.donorProfile.update({
      where: { id: donorId },
      data: { nextEligibleAt, state },
    });
  }

  toView(donor: DonorProfile, asOf: Date = new Date()): EligibilityView {
    const effective = effectiveEligibleAt(donor.nextEligibleAt, donor.deferredUntil, asOf);
    return {
      state: donor.state,
      nextEligibleAt: donor.nextEligibleAt,
      deferredUntil: donor.deferredUntil,
      effectiveEligibleAt: donor.state === 'PERM_DEFERRED' ? null : effective,
      canDonateNow: donor.state === 'PERM_DEFERRED' ? false : canDonateNow(effective, asOf),
    };
  }

  async getEligibility(donorId: string, asOf: Date = new Date()): Promise<EligibilityView> {
    const donor = await this.prisma.donorProfile.findUniqueOrThrow({ where: { id: donorId } });
    return this.toView(donor, asOf);
  }
}
