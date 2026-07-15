import { Module } from '@nestjs/common';
import { QrModule } from '../qr/qr.module';
import { AllocationService } from './allocation.service';
import { DoctorTrustService } from './doctor-trust.service';
import { ReservationExpiryService } from './jobs/reservation-expiry.service';
import { ReservationsController } from './reservations.controller';
import { ReservationsScheduler } from './reservations.scheduler';
import { ReservationsService } from './reservations.service';

@Module({
  imports: [QrModule],
  controllers: [ReservationsController],
  providers: [
    ReservationsService,
    AllocationService,
    DoctorTrustService,
    ReservationExpiryService,
    ReservationsScheduler,
  ],
  exports: [ReservationExpiryService, DoctorTrustService],
})
export class ReservationsModule {}
