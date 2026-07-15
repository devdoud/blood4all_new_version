import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { LotExpiryService } from './jobs/lot-expiry.service';
import { ThresholdCheckService } from './jobs/threshold-check.service';

/**
 * Câblage horaire des jobs de stock (plan §5.7). La logique vit dans les services
 * — testée avec horloge injectée — le scheduler ne fait que déclencher.
 */
@Injectable()
export class StockScheduler {
  constructor(
    private readonly lotExpiry: LotExpiryService,
    private readonly thresholdCheck: ThresholdCheckService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async hourly(): Promise<void> {
    await this.lotExpiry.run();
    await this.thresholdCheck.runSweep();
  }
}
