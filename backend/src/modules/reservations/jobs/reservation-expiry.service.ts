import { Injectable, Logger } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { newId } from '../../../common/ids';
import { PrismaService } from '../../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { NotificationTypes } from '../../notifications/notification-types';
import { NotificationsService } from '../../notifications/notifications.service';
import { DoctorTrustService } from '../doctor-trust.service';

/**
 * Job `reservation.expire` (plan §5.7, EF-M4-04) : toute réservation PENDING ou
 * CONFIRMED dont l'échéance est dépassée passe à EXPIRED — le stock qu'elle
 * immobilisait redevient disponible par simple changement de statut (aucun
 * décrément physique n'avait eu lieu). Idempotent : filtre sur les statuts actifs.
 * Après chaque expiration, le taux d'expiration du médecin est réévalué (annexe A.6).
 */
@Injectable()
export class ReservationExpiryService {
  private readonly logger = new Logger(ReservationExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly trust: DoctorTrustService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async run(now: Date = new Date()): Promise<{ expired: number }> {
    const stale = await this.prisma.reservation.findMany({
      where: {
        status: { in: [ReservationStatus.PENDING, ReservationStatus.CONFIRMED] },
        expiresAt: { lte: now },
      },
      select: {
        id: true,
        status: true,
        doctorId: true,
        bankId: true,
        product: true,
        bloodGroup: true,
        quantity: true,
      },
    });

    for (const reservation of stale) {
      await this.prisma.$transaction([
        this.prisma.reservation.update({
          where: { id: reservation.id },
          data: { status: ReservationStatus.EXPIRED },
        }),
        this.prisma.reservationEvent.create({
          data: {
            id: newId(),
            reservationId: reservation.id,
            fromStatus: reservation.status,
            toStatus: ReservationStatus.EXPIRED,
            actorId: null, // système
          },
        }),
      ]);
      this.logger.warn(`Réservation expirée: ${reservation.id} — stock libéré`);

      // EF-M4-04 : médecin et banque notifiés ; audit acteur système (EF-M5-01).
      await this.audit.log({
        action: 'RESERVATION_EXPIRED',
        entity: 'reservations',
        entityId: reservation.id,
      });
      const summary = `${reservation.quantity} poche(s) ${reservation.product} ${reservation.bloodGroup}`;
      await this.notifications.notifyDoctorByProfile(reservation.doctorId, {
        type: NotificationTypes.RESERVATION_EXPIRED,
        title: 'Réservation expirée',
        body: `Le délai de retrait est dépassé : ${summary} — le stock a été libéré.`,
        data: { reservationId: reservation.id },
      });
      await this.notifications.notifyBankStaff(reservation.bankId, {
        type: NotificationTypes.RESERVATION_EXPIRED,
        title: 'Réservation expirée sans retrait',
        body: `${summary} de nouveau disponible(s).`,
        data: { reservationId: reservation.id },
      });

      await this.trust.checkExpiryRate(reservation.doctorId);
    }

    return { expired: stale.length };
  }
}
