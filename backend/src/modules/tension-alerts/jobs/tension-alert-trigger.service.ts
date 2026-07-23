import { Injectable, Logger } from '@nestjs/common';
import { ThresholdCheckService } from '../../stock/jobs/threshold-check.service';
import { TensionAlertsService } from '../tension-alerts.service';

/**
 * Job périodique (EF-M9-01) : réutilise la détection de seuil du stock (B2)
 * pour déclencher/rafraîchir une alerte de tension par breach, puis solliciter
 * les donneurs candidats. Découplé de StockModule (qui ignore tout de la
 * mobilisation) pour éviter une dépendance circulaire entre modules — voir
 * DECISIONS.md.
 */
@Injectable()
export class TensionAlertTriggerService {
  private readonly logger = new Logger(TensionAlertTriggerService.name);

  constructor(
    private readonly thresholdCheck: ThresholdCheckService,
    private readonly tensionAlerts: TensionAlertsService,
  ) {}

  async run(now: Date = new Date()): Promise<{ alerts: number }> {
    const breaches = await this.thresholdCheck.runSweep(now);
    for (const breach of breaches) {
      const alert = await this.tensionAlerts.findOrCreateForBreach(breach, now);
      await this.tensionAlerts.notifyCandidates(alert.id, now);
    }
    if (breaches.length > 0) {
      this.logger.log(`Déclenchement tension: ${breaches.length} breach(es) traité(s)`);
    }
    return { alerts: breaches.length };
  }
}
