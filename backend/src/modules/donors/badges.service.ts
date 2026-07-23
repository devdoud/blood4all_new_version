import { Injectable, Logger } from '@nestjs/common';
import { DonorBadge } from '@prisma/client';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Jalons de reconnaissance (EF-M10-01). Les paliers comptent TOUTE visite —
 * tout `Donation` enregistré, quelle que soit son issue — ce qui implémente
 * directement ENF-ETH-02 : la démarche est reconnue même en cas d'ajournement,
 * sans qu'un badge « démarche » distinct soit nécessaire.
 */
@Injectable()
export class BadgesService {
  private readonly logger = new Logger(BadgesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async checkAndAward(donorId: string): Promise<DonorBadge[]> {
    const [visitCount, badges, already] = await Promise.all([
      this.prisma.donation.count({ where: { donorId } }),
      this.prisma.badge.findMany(),
      this.prisma.donorBadge.findMany({ where: { donorId }, select: { badgeCode: true } }),
    ]);

    const alreadyCodes = new Set(already.map((b) => b.badgeCode));
    const toAward = badges.filter((b) => b.milestone <= visitCount && !alreadyCodes.has(b.code));
    if (toAward.length === 0) {
      return [];
    }

    const awarded = await this.prisma.$transaction(
      toAward.map((badge) =>
        this.prisma.donorBadge.create({
          data: { id: newId(), donorId, badgeCode: badge.code },
        }),
      ),
    );
    this.logger.log(`Badges attribués à ${donorId}: ${toAward.map((b) => b.code).join(', ')}`);
    return awarded;
  }

  listForDonor(donorId: string) {
    return this.prisma.donorBadge.findMany({
      where: { donorId },
      include: { badge: true },
      orderBy: { awardedAt: 'asc' },
    });
  }
}
