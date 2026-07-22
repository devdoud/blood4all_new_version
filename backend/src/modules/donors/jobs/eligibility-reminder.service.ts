import { Injectable, Logger } from '@nestjs/common';
import { DonorState } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationTypes } from '../../notifications/notification-types';
import { NotificationsService } from '../../notifications/notifications.service';

const REMINDER_DEDUP_HOURS = 24 * 370; // couvre un cycle d'éligibilité complet (> 1 an)

/**
 * Job `donor.eligibility-reminder` (plan §5.7, EF-M7-03) : notifie chaque donneur
 * dont la fenêtre d'éligibilité vient de s'ouvrir. Idempotent via la déduplication
 * de NotificationsService, clé par date d'éligibilité exacte — un nouveau don
 * change `nextEligibleAt` et fait naturellement naître une nouvelle clé.
 *
 * Portée B7 : les donneurs disposant d'un compte applicatif (push/in-app, avec
 * repli SMS si besoin). Les donneurs « profil léger » SMS uniquement seront
 * couverts par le moteur de sollicitation du lot B8 (quotas ENF-ETH-04) — voir
 * DECISIONS.md.
 */
@Injectable()
export class EligibilityReminderService {
  private readonly logger = new Logger(EligibilityReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async run(now: Date = new Date()): Promise<{ notified: number }> {
    const donors = await this.prisma.donorProfile.findMany({
      where: {
        state: { not: DonorState.PERM_DEFERRED },
        nextEligibleAt: { lte: now },
        userId: { not: null },
      },
      select: { id: true, userId: true, nextEligibleAt: true },
    });

    for (const donor of donors) {
      await this.notifications.notifyUser(donor.userId!, {
        type: NotificationTypes.DONOR_ELIGIBLE_AGAIN,
        title: 'Vous pouvez donner à nouveau',
        body: 'Votre fenêtre d’éligibilité est ouverte. Prenez rendez-vous dans une banque proche.',
        dedupKey: `eligibility:${donor.id}:${donor.nextEligibleAt!.toISOString()}`,
        dedupTtlHours: REMINDER_DEDUP_HOURS,
      });
    }

    if (donors.length > 0) {
      this.logger.log(`Rappels d'éligibilité envoyés: ${donors.length}`);
    }
    return { notified: donors.length };
  }
}
