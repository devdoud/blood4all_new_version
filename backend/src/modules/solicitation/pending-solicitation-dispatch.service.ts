import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SmsChannel } from '../notifications/channels';
import { NotificationType, NotificationTypes } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { SolicitationKind } from './solicitation.service';

const KIND_TO_TYPE: Record<SolicitationKind, NotificationType> = {
  tension_alert: NotificationTypes.TENSION_ALERT,
  reactivation: NotificationTypes.DONOR_REACTIVATION,
};

/**
 * Job de purge des sollicitations différées (plan §5.6 étape 6). Dispatche
 * tout `PendingSolicitation` dont l'heure d'envoi est échue — immédiate ou
 * reportée par les heures de silence. Idempotent : ne traite que `sentAt IS NULL`.
 */
@Injectable()
export class PendingSolicitationDispatchService {
  private readonly logger = new Logger(PendingSolicitationDispatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly sms: SmsChannel,
  ) {}

  async run(now: Date = new Date()): Promise<{ dispatched: number }> {
    const due = await this.prisma.pendingSolicitation.findMany({
      where: { sendAt: { lte: now }, sentAt: null },
      include: { donor: { select: { userId: true, smsOnly: true, phone: true } } },
    });

    for (const pending of due) {
      const type = KIND_TO_TYPE[pending.kind as SolicitationKind] ?? NotificationTypes.TENSION_ALERT;
      if (pending.donor.userId) {
        await this.notifications.notifyUser(pending.donor.userId, {
          type,
          title: pending.title,
          body: pending.body,
          data: (pending.data as Record<string, unknown> | null) ?? undefined,
        });
      } else if (pending.donor.smsOnly && pending.donor.phone) {
        await this.sms.send(pending.donor.phone, `${pending.title} — ${pending.body}`);
      }
      await this.prisma.pendingSolicitation.update({
        where: { id: pending.id },
        data: { sentAt: now },
      });
    }

    if (due.length > 0) {
      this.logger.log(`Sollicitations dispatchées: ${due.length}`);
    }
    return { dispatched: due.length };
  }
}
