import { Injectable, Logger } from '@nestjs/common';
import { BloodGroup, LotStatus, ProductType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationTypes } from '../../notifications/notification-types';
import { NotificationsService } from '../../notifications/notifications.service';

export interface ThresholdBreach {
  bankId: string;
  product: ProductType;
  bloodGroup: BloodGroup;
  available: number;
  minUnits: number;
}

/**
 * Job `stock.threshold-check` (plan §5.7, EF-M2-04) : détecte les stocks passés
 * sous le seuil configuré. Appelé sur événement (chaque mutation de stock) et en
 * balayage horaire. Idempotent : pur calcul, sans effet d'écriture.
 * Lot B5 : notification au gestionnaire · Lot B8 : création de TensionAlert.
 */
@Injectable()
export class ThresholdCheckService {
  private readonly logger = new Logger(ThresholdCheckService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async checkBank(bankId: string, now: Date = new Date()): Promise<ThresholdBreach[]> {
    const [thresholds, grouped] = await Promise.all([
      this.prisma.stockThreshold.findMany({ where: { bankId } }),
      this.prisma.stockLot.groupBy({
        by: ['product', 'bloodGroup'],
        where: { bankId, status: LotStatus.AVAILABLE, expiresAt: { gt: now } },
        _sum: { quantity: true },
      }),
    ]);

    const availableByKey = new Map(
      grouped.map((row) => [`${row.product}:${row.bloodGroup}`, row._sum.quantity ?? 0]),
    );
    const breaches = thresholds
      .map((threshold) => ({
        bankId,
        product: threshold.product,
        bloodGroup: threshold.bloodGroup,
        available: availableByKey.get(`${threshold.product}:${threshold.bloodGroup}`) ?? 0,
        minUnits: threshold.minUnits,
      }))
      .filter((item) => item.available < item.minUnits);

    for (const breach of breaches) {
      this.logger.warn(
        `Stock sous seuil: banque ${breach.bankId} ${breach.product} ${breach.bloodGroup} — ${breach.available}/${breach.minUnits}`,
      );
      // EF-M2-04 : gestionnaire notifié — dédupliqué 24 h (le check tourne à chaque mutation).
      await this.notifications.notifyBankManagers(breach.bankId, {
        type: NotificationTypes.STOCK_BELOW_THRESHOLD,
        title: 'Stock sous le seuil d’alerte',
        body: `${breach.product} ${breach.bloodGroup} : ${breach.available} poche(s) restante(s) (seuil : ${breach.minUnits}).`,
        dedupKey: `${breach.bankId}:${breach.product}:${breach.bloodGroup}`,
        dedupTtlHours: 24,
      });
    }
    return breaches;
  }

  async runSweep(now: Date = new Date()): Promise<ThresholdBreach[]> {
    const banks = await this.prisma.stockThreshold.groupBy({ by: ['bankId'] });
    const all: ThresholdBreach[] = [];
    for (const { bankId } of banks) {
      all.push(...(await this.checkBank(bankId, now)));
    }
    return all;
  }
}
