import { Module } from '@nestjs/common';
import { SearchModule } from '../search/search.module';
import { DonorsController } from './donors.controller';
import { EligibilityService } from './eligibility.service';
import { EligibilityReminderService } from './jobs/eligibility-reminder.service';
import { LifecycleSweepService } from './jobs/lifecycle-sweep.service';
import { DonorsScheduler } from './donors.scheduler';

@Module({
  imports: [SearchModule],
  controllers: [DonorsController],
  providers: [EligibilityService, EligibilityReminderService, LifecycleSweepService, DonorsScheduler],
  exports: [EligibilityService],
})
export class DonorsModule {}
