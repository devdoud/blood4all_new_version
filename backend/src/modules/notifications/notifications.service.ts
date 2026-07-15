import { Injectable, Logger } from '@nestjs/common';
import { NotifChannel, Notification, Prisma } from '@prisma/client';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { PushChannel, SmsChannel } from './channels';
import { CRITICAL_TYPES, NotificationType } from './notification-types';

export interface NotifyInput {
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  /** Déduplication : même type + même clé sous `dedupTtlHours` → pas de renvoi (anti-spam seuils). */
  dedupKey?: string;
  dedupTtlHours?: number;
}

/**
 * Service central de notifications (EF-M6-01/02/03).
 * Toujours persisté en in-app (centre de notifications) ; push tenté ;
 * repli SMS pour les types critiques si le push échoue.
 * Une panne de canal n'échoue JAMAIS l'opération métier appelante.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushChannel,
    private readonly sms: SmsChannel,
  ) {}

  async notifyUser(userId: string, input: NotifyInput): Promise<void> {
    try {
      if (input.dedupKey) {
        const since = new Date(Date.now() - (input.dedupTtlHours ?? 24) * 3600_000);
        const existing = await this.prisma.notification.findFirst({
          where: {
            userId,
            type: input.type,
            createdAt: { gte: since },
            data: { path: ['dedupKey'], equals: input.dedupKey },
          },
          select: { id: true },
        });
        if (existing) {
          return;
        }
      }

      await this.prisma.notification.create({
        data: {
          id: newId(),
          userId,
          type: input.type,
          title: input.title,
          body: input.body,
          channel: NotifChannel.IN_APP,
          data: {
            ...(input.data ?? {}),
            ...(input.dedupKey ? { dedupKey: input.dedupKey } : {}),
          } as unknown as Prisma.InputJsonValue,
        },
      });

      const pushed = await this.push.send(userId, input.title, input.body);
      if (!pushed && CRITICAL_TYPES.includes(input.type)) {
        const user = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { phone: true },
        });
        if (user?.phone) {
          await this.sms.send(user.phone, `${input.title} — ${input.body}`);
        }
      }
    } catch (error) {
      this.logger.error(
        `Échec de notification (${input.type} → ${userId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Notifie tout le personnel d'une banque (agents + gestionnaire). */
  async notifyBankStaff(bankId: string, input: NotifyInput): Promise<void> {
    const staff = await this.prisma.bankStaff.findMany({
      where: { bankId },
      select: { userId: true },
    });
    await Promise.all(staff.map((member) => this.notifyUser(member.userId, input)));
  }

  /** Notifie le(s) gestionnaire(s) d'une banque uniquement (seuils, EF-M2-04). */
  async notifyBankManagers(bankId: string, input: NotifyInput): Promise<void> {
    const managers = await this.prisma.bankStaff.findMany({
      where: { bankId, isManager: true },
      select: { userId: true },
    });
    await Promise.all(managers.map((manager) => this.notifyUser(manager.userId, input)));
  }

  /** Notifie un médecin via son profil. */
  async notifyDoctorByProfile(doctorProfileId: string, input: NotifyInput): Promise<void> {
    const profile = await this.prisma.doctorProfile.findUnique({
      where: { id: doctorProfileId },
      select: { userId: true },
    });
    if (profile) {
      await this.notifyUser(profile.userId, input);
    }
  }

  // ---------- Centre de notifications (EF-M6-03) ----------

  async listForUser(
    userId: string,
    onlyUnread: boolean,
    page: number,
    limit: number,
  ): Promise<{
    data: Notification[];
    meta: { page: number; limit: number; total: number; unread: number };
  }> {
    const where = { userId, ...(onlyUnread ? { readAt: null } : {}) };
    const [data, total, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { data, meta: { page, limit, total, unread } };
  }

  /** Marque comme lue — silencieusement sans effet si la notification n'appartient pas à l'appelant. */
  async markRead(userId: string, notificationId: string): Promise<{ updated: boolean }> {
    const result = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count > 0 };
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }
}
