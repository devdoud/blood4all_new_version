import { Injectable, Logger } from '@nestjs/common';
import { LotStatus, MovementType } from '@prisma/client';
import { newId } from '../../../common/ids';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationTypes } from '../../notifications/notification-types';
import { NotificationsService } from '../../notifications/notifications.service';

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

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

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
      this.logger.warn(
        `Lot périmé: ${lot.id} (banque ${lot.bankId}, ${lot.product} ${lot.bloodGroup}, ${lot.quantity} poche(s))`,
      );
      // EF-M2-06 : la banque est notifiée et doit détruire les poches.
      await this.notifications.notifyBankStaff(lot.bankId, {
        type: NotificationTypes.LOT_EXPIRED,
        title: 'Lot périmé retiré du stock',
        body: `${lot.quantity} poche(s) ${lot.product} ${lot.bloodGroup} périmée(s) — à détruire selon la procédure.`,
        data: { lotId: lot.id },
      });
    }

    return { expiredLots: lots.length };
  }
}
