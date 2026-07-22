import { Injectable, Logger } from '@nestjs/common';
import { DonationOutcome, DonorState } from '@prisma/client';
import { computeDonorState } from '../../../domain/donor-lifecycle/donor-lifecycle';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * Job `donor.lifecycle-sweep` (plan §5.7) : recalcule l'état de chaque donneur
 * non terminal depuis son historique réel de dons — plutôt que de mémoriser un
 * « état antérieur » figé, le nouvel état est recalculé à chaque passage
 * (idempotent par construction). Couvre à la fois :
 *  - REGULAR/FIRST_TIME sans don depuis 18 mois → INACTIVE ;
 *  - PAUSED dont l'ajournement est passé → état recalculé depuis l'historique.
 * PERM_DEFERRED est ignoré : état terminal (Volet 2 §8.2).
 */
@Injectable()
export class LifecycleSweepService {
  private readonly logger = new Logger(LifecycleSweepService.name);

  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date = new Date()): Promise<{ updated: number }> {
    const donors = await this.prisma.donorProfile.findMany({
      where: { state: { not: DonorState.PERM_DEFERRED } },
      select: { id: true, state: true, deferredUntil: true },
    });

    let updated = 0;
    for (const donor of donors) {
      const donations = await this.prisma.donation.findMany({
        where: { donorId: donor.id, outcome: DonationOutcome.COLLECTED },
        select: { donatedAt: true },
      });
      const nextState = computeDonorState({
        currentState: donor.state,
        collectedDonationDates: donations.map((d) => d.donatedAt),
        deferredUntil: donor.deferredUntil,
        asOf: now,
      });
      if (nextState !== donor.state) {
        await this.prisma.donorProfile.update({
          where: { id: donor.id },
          data: { state: nextState },
        });
        updated++;
      }
    }

    if (updated > 0) {
      this.logger.log(`Balayage du cycle de vie donneur: ${updated} état(s) mis à jour`);
    }
    return { updated };
  }
}
