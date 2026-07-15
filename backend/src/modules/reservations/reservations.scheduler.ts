import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DoctorTrustService } from './doctor-trust.service';
import { ReservationExpiryService } from './jobs/reservation-expiry.service';

/** Câblage des jobs réservation/confiance (plan §5.7) — la logique vit dans les services. */
@Injectable()
export class ReservationsScheduler {
  constructor(
    private readonly expiry: ReservationExpiryService,
    private readonly trust: DoctorTrustService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async everyMinute(): Promise<void> {
    await this.expiry.run();
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async daily(): Promise<void> {
    await this.trust.promoteEligibleDoctors();
    await this.trust.reverifySweep();
  }
}
