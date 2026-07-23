import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { TensionAlertResolveService } from './jobs/tension-alert-resolve.service';
import { TensionAlertTriggerService } from './jobs/tension-alert-trigger.service';

@Injectable()
export class TensionAlertsScheduler {
  constructor(
    private readonly trigger: TensionAlertTriggerService,
    private readonly resolve: TensionAlertResolveService,
  ) {}

  @Cron('*/15 * * * *')
  async triggerSweep(): Promise<void> {
    await this.trigger.run();
  }

  @Cron(CronExpression.EVERY_HOUR)
  async resolveSweep(): Promise<void> {
    await this.resolve.run();
  }
}
