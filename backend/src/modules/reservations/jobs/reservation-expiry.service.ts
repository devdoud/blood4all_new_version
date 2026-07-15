import { Injectable, Logger } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { newId } from '../../../common/ids';
import { PrismaService } from '../../../prisma/prisma.service';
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
  ) {}

  async run(now: Date = new Date()): Promise<{ expired: number }> {
    const stale = await this.prisma.reservation.findMany({
      where: {
        status: { in: [ReservationStatus.PENDING, ReservationStatus.CONFIRMED] },
        expiresAt: { lte: now },
      },
      select: { id: true, status: true, doctorId: true },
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
      // Lot B5 : notifications médecin + banque (EF-M4-04).
      this.logger.warn(`Réservation expirée: ${reservation.id} — stock libéré`);
      await this.trust.checkExpiryRate(reservation.doctorId);
    }

    return { expired: stale.length };
  }
}
