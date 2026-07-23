import { Injectable, Logger } from '@nestjs/common';
import { AlertStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { AvailabilityService } from '../../stock/availability.service';
import { TensionAlertsService } from '../tension-alerts.service';

/**
 * Job `alert.resolve` (plan §5.7, EF-M9-06) : une alerte se résout quand le
 * stock revient au-dessus du seuil qui l'a déclenchée — pas seulement quand
 * `collectedUnits` atteint `targetUnits` (des poches ont pu arriver par
 * transfert, pas seulement par don). Les alertes échues sans résolution
 * expirent silencieusement (pas de remerciement).
 */
@Injectable()
export class TensionAlertResolveService {
  private readonly logger = new Logger(TensionAlertResolveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly tensionAlerts: TensionAlertsService,
  ) {}

  async run(now: Date = new Date()): Promise<{ resolved: number; expired: number }> {
    const active = await this.prisma.tensionAlert.findMany({
      where: { status: AlertStatus.ACTIVE },
    });

    let resolved = 0;
    let expired = 0;
    for (const alert of active) {
      if (alert.expiresAt <= now) {
        await this.prisma.tensionAlert.update({
          where: { id: alert.id },
          data: { status: AlertStatus.EXPIRED },
        });
        expired++;
        continue;
      }

      const threshold = await this.prisma.stockThreshold.findUnique({
        where: {
          bankId_bloodGroup_product: {
            bankId: alert.bankId,
            bloodGroup: alert.bloodGroup,
            product: alert.product,
          },
        },
      });
      if (!threshold) continue; // seuil retiré entretemps : rien à évaluer

      const cells = await this.availability.availabilityByBank(alert.bankId, now);
      const cell = cells.find((c) => c.product === alert.product && c.bloodGroup === alert.bloodGroup);
      const available = cell?.available ?? 0;

      if (available >= threshold.minUnits) {
        await this.tensionAlerts.resolveAndThank(alert.id, now);
        resolved++;
      }
    }

    if (resolved + expired > 0) {
      this.logger.log(`Alertes de tension: ${resolved} résolue(s), ${expired} expirée(s)`);
    }
    return { resolved, expired };
  }
}
