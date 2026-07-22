import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppointmentReminderService } from './jobs/appointment-reminder.service';

@Injectable()
export class AppointmentsScheduler {
  constructor(private readonly reminders: AppointmentReminderService) {}

  @Cron(CronExpression.EVERY_DAY_AT_8AM)
  async dailyReminders(): Promise<void> {
    await this.reminders.run();
  }
}
