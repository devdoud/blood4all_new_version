import { Injectable, Logger } from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationTypes } from '../../notifications/notification-types';
import { NotificationsService } from '../../notifications/notifications.service';

const DAY_MS = 24 * 3600_000;
const MISSED_GRACE_DAYS = 1; // on ne marque MISSED que le lendemain (jamais le jour même)

function sameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

/**
 * Job de rappels de rendez-vous (plan T-703, EF-M7-05) : notification à J-2 et
 * jour J, idempotente via les indicateurs `remindedJ2`/`remindedJ0`. Balaie
 * aussi les rendez-vous dépassés sans suite pour les marquer MISSED — utile au
 * suivi (EF-M8-02) et évite qu'un créneau passé reste éternellement SCHEDULED.
 */
@Injectable()
export class AppointmentReminderService {
  private readonly logger = new Logger(AppointmentReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async run(now: Date = new Date()): Promise<{ remindedJ2: number; remindedJ0: number; missed: number }> {
    const scheduled = await this.prisma.appointment.findMany({
      where: { status: AppointmentStatus.SCHEDULED },
      include: { donor: { select: { userId: true } } },
    });

    let remindedJ2 = 0;
    let remindedJ0 = 0;
    let missed = 0;
    const j2Target = new Date(now.getTime() + 2 * DAY_MS);
    const missedCutoff = new Date(now.getTime() - MISSED_GRACE_DAYS * DAY_MS);

    for (const appointment of scheduled) {
      if (appointment.slotAt < missedCutoff) {
        await this.prisma.appointment.update({
          where: { id: appointment.id },
          data: { status: AppointmentStatus.MISSED },
        });
        missed++;
        continue;
      }

      if (!appointment.remindedJ2 && sameCalendarDay(appointment.slotAt, j2Target)) {
        await this.remind(appointment.donor.userId, appointment.id, appointment.slotAt, 'J-2');
        await this.prisma.appointment.update({
          where: { id: appointment.id },
          data: { remindedJ2: true },
        });
        remindedJ2++;
      }

      if (!appointment.remindedJ0 && sameCalendarDay(appointment.slotAt, now)) {
        await this.remind(appointment.donor.userId, appointment.id, appointment.slotAt, 'jour J');
        await this.prisma.appointment.update({
          where: { id: appointment.id },
          data: { remindedJ0: true },
        });
        remindedJ0++;
      }
    }

    if (remindedJ2 + remindedJ0 + missed > 0) {
      this.logger.log(`Rappels RDV: J-2=${remindedJ2}, J0=${remindedJ0}, manqués=${missed}`);
    }
    return { remindedJ2, remindedJ0, missed };
  }

  private async remind(
    userId: string | null,
    appointmentId: string,
    slotAt: Date,
    when: string,
  ): Promise<void> {
    if (!userId) return; // donneur SMS uniquement — couvert par le canal M15 (lot B9)
    await this.notifications.notifyUser(userId, {
      type: NotificationTypes.APPOINTMENT_REMINDER,
      title: when === 'jour J' ? "C'est aujourd'hui !" : 'Rendez-vous de don dans 2 jours',
      body: `Votre rendez-vous de don est prévu le ${slotAt.toISOString().slice(0, 10)}.`,
      dedupKey: `appointment:${appointmentId}:${when}`,
      dedupTtlHours: 24 * 7,
    });
  }
}
