import { Module } from '@nestjs/common';
import { SearchModule } from '../search/search.module';
import { SolicitationModule } from '../solicitation/solicitation.module';
import { BadgesService } from './badges.service';
import { DonorsController } from './donors.controller';
import { EligibilityService } from './eligibility.service';
import { EligibilityReminderService } from './jobs/eligibility-reminder.service';
import { LifecycleSweepService } from './jobs/lifecycle-sweep.service';
import { ReactivationService } from './jobs/reactivation.service';
import { DonorsScheduler } from './donors.scheduler';

@Module({
  imports: [SearchModule, SolicitationModule],
  controllers: [DonorsController],
  providers: [
    EligibilityService,
    BadgesService,
    EligibilityReminderService,
    LifecycleSweepService,
    ReactivationService,
    DonorsScheduler,
  ],
  exports: [EligibilityService, BadgesService],
})
export class DonorsModule {}
