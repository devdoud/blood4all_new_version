import { Module } from '@nestjs/common';
import { DonorsModule } from '../donors/donors.module';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsScheduler } from './appointments.scheduler';
import { AppointmentsService } from './appointments.service';
import { AppointmentReminderService } from './jobs/appointment-reminder.service';

@Module({
  imports: [DonorsModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, AppointmentReminderService, AppointmentsScheduler],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
