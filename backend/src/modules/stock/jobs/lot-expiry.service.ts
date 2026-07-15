import { Injectable, Logger } from '@nestjs/common';
import { LotStatus, MovementType } from '@prisma/client';
import { newId } from '../../../common/ids';
import { PrismaService } from '../../../prisma/prisma.service';

export const SYSTEM_ACTOR = 'system';

/**
 * Job `lot.expire` (plan §5.7, EF-M2-06) : les lots périmés passent à EXPIRED
 * et sortent des résultats de recherche. Idempotent : seuls les lots encore
 * AVAILABLE sont traités ; une seconde exécution ne produit aucun mouvement.
 * La quantité du lot est conservée (poches physiques en attente de destruction) ;
 * le mouvement EXPIRY trace la perte de stock utilisable.
 */
@Injectable()
export class LotExpiryService {
  private readonly logger = new Logger(LotExpiryService.name);

  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date = new Date()): Promise<{ expiredLots: number }> {
    const lots = await this.prisma.stockLot.findMany({
      where: { status: LotStatus.AVAILABLE, expiresAt: { lte: now } },
    });

    for (const lot of lots) {
      await this.prisma.$transaction([
        this.prisma.stockLot.update({
          where: { id: lot.id },
          data: { status: LotStatus.EXPIRED },
        }),
        this.prisma.stockMovement.create({
          data: {
            id: newId(),
            lotId: lot.id,
            type: MovementType.EXPIRY,
            delta: -lot.quantity,
            reason: 'Péremption automatique',
            actorId: SYSTEM_ACTOR,
          },
        }),
      ]);
      // Lot B5 : notification à la banque (EF-M2-06)
      this.logger.warn(
        `Lot périmé: ${lot.id} (banque ${lot.bankId}, ${lot.product} ${lot.bloodGroup}, ${lot.quantity} poche(s))`,
      );
    }

    return { expiredLots: lots.length };
  }
}
