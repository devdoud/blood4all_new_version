import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EligibilityReminderService } from './jobs/eligibility-reminder.service';
import { LifecycleSweepService } from './jobs/lifecycle-sweep.service';

/** Câblage quotidien des jobs donneurs (plan §5.7). Logique testée dans les services. */
@Injectable()
export class DonorsScheduler {
  constructor(
    private readonly eligibilityReminder: EligibilityReminderService,
    private readonly lifecycleSweep: LifecycleSweepService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_9AM)
  async dailyEligibilityReminder(): Promise<void> {
    await this.eligibilityReminder.run();
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async dailyLifecycleSweep(): Promise<void> {
    await this.lifecycleSweep.run();
  }
}
