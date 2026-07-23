import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EligibilityReminderService } from './jobs/eligibility-reminder.service';
import { LifecycleSweepService } from './jobs/lifecycle-sweep.service';
import { ReactivationService } from './jobs/reactivation.service';

/** Câblage des jobs donneurs (plan §5.7). Logique testée dans les services. */
@Injectable()
export class DonorsScheduler {
  constructor(
    private readonly eligibilityReminder: EligibilityReminderService,
    private readonly lifecycleSweep: LifecycleSweepService,
    private readonly reactivation: ReactivationService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_9AM)
  async dailyEligibilityReminder(): Promise<void> {
    await this.eligibilityReminder.run();
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async dailyLifecycleSweep(): Promise<void> {
    await this.lifecycleSweep.run();
  }

  @Cron(CronExpression.EVERY_WEEK)
  async weeklyReactivation(): Promise<void> {
    await this.reactivation.run();
  }
}
