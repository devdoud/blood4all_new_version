import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Règles de confiance médecin (plan §5.8, annexe A du Volet 1) :
 * plafonds par niveau, suspension automatique, signalements banques,
 * promotion T1→T2 sur historique sain, re-vérification annuelle.
 */

/** Plafonds par niveau de confiance (EF-M4-10) — paramétrables via référentiel au lot B6. */
export const RESERVATION_CAPS: Record<number, { active: number; daily: number }> = {
  1: { active: 3, daily: 5 },
  2: { active: 6, daily: 10 },
};

/** Suspension auto : parmi les N dernières réservations (min. 3), > 50 % expirées (annexe A.6). */
const EXPIRY_RATE_WINDOW = 10;
const EXPIRY_RATE_MIN_SAMPLE = 3;
const EXPIRY_RATE_THRESHOLD = 0.5;

/** Promotion T1→T2 : ≥ 5 retraits honorés sur 6 mois, aucun signalement non résolu (annexe A.5). */
const PROMOTION_WITHDRAWN_MIN = 5;
const PROMOTION_WINDOW_MONTHS = 6;

/** Gel après signalements de 2 banques distinctes (EF-M1-10). */
const FLAG_DISTINCT_BANKS = 2;

const REVERIFY_GRACE_DAYS = 30; // EF-M1-09

@Injectable()
export class DoctorTrustService {
  private readonly logger = new Logger(DoctorTrustService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Garde d'entrée de toute création de réservation. */
  async assertCanReserve(doctor: {
    profileId: string;
    trustLevel: number;
    reservationSuspended: boolean;
  }): Promise<void> {
    if (doctor.reservationSuspended) {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        'Votre capacité de réservation est suspendue suite à des anomalies. Contactez le support Blood4All.',
        HttpStatus.FORBIDDEN,
      );
    }
    const caps = RESERVATION_CAPS[doctor.trustLevel];
    if (!caps) {
      throw new AppException(
        ErrorCodes.INSUFFICIENT_TRUST,
        'Votre compte est en attente de vérification.',
        HttpStatus.FORBIDDEN,
      );
    }

    const [active, last24h] = await Promise.all([
      this.prisma.reservation.count({
        where: {
          doctorId: doctor.profileId,
          status: { in: [ReservationStatus.PENDING, ReservationStatus.CONFIRMED] },
        },
      }),
      this.prisma.reservation.count({
        where: {
          doctorId: doctor.profileId,
          createdAt: { gt: new Date(Date.now() - 24 * 3600_000) },
        },
      }),
    ]);

    if (active >= caps.active) {
      throw new AppException(
        ErrorCodes.RESERVATION_CAP_REACHED,
        `Vous avez déjà ${active} réservation(s) en cours (plafond : ${caps.active}). Annulez ou attendez le retrait avant d'en créer une nouvelle.`,
        HttpStatus.CONFLICT,
        { active, cap: caps.active },
      );
    }
    if (last24h >= caps.daily) {
      throw new AppException(
        ErrorCodes.RESERVATION_CAP_REACHED,
        `Plafond de ${caps.daily} réservations par 24 h atteint. Pour une demande exceptionnelle, contactez directement la banque.`,
        HttpStatus.CONFLICT,
        { last24h, cap: caps.daily },
      );
    }
  }

  /** Confirmation automatique en urgence vitale immédiate : T2 uniquement (EF-M4-03). */
  autoConfirmAllowed(doctor: { trustLevel: number }): boolean {
    return doctor.trustLevel === 2;
  }

  /**
   * Signalement banque (EF-M1-10) : deux banques distinctes avec signalements
   * non résolus → gel préventif de la capacité de réservation.
   */
  async recordFlag(
    reservation: { id: string; doctorId: string },
    bankId: string,
    reporterId: string,
    reason: string,
  ): Promise<void> {
    try {
      await this.prisma.reservationFlag.create({
        data: { id: newId(), reservationId: reservation.id, bankId, reporterId, reason },
      });
    } catch {
      throw new AppException(
        ErrorCodes.CONFLICT,
        'Votre banque a déjà signalé cette réservation.',
        HttpStatus.CONFLICT,
      );
    }

    const flags = await this.prisma.reservationFlag.findMany({
      where: { resolvedAt: null, reservation: { doctorId: reservation.doctorId } },
      select: { bankId: true },
    });
    const distinctBanks = new Set(flags.map((flag) => flag.bankId));
    if (distinctBanks.size >= FLAG_DISTINCT_BANKS) {
      await this.suspend(
        reservation.doctorId,
        `signalements de ${distinctBanks.size} banques distinctes`,
      );
    }
  }

  /** Après chaque expiration : taux d'expiration des dernières réservations (annexe A.6). */
  async checkExpiryRate(doctorProfileId: string): Promise<void> {
    const recent = await this.prisma.reservation.findMany({
      where: { doctorId: doctorProfileId },
      orderBy: { createdAt: 'desc' },
      take: EXPIRY_RATE_WINDOW,
      select: { status: true },
    });
    if (recent.length < EXPIRY_RATE_MIN_SAMPLE) {
      return;
    }
    const expired = recent.filter((r) => r.status === ReservationStatus.EXPIRED).length;
    if (expired / recent.length > EXPIRY_RATE_THRESHOLD) {
      await this.suspend(
        doctorProfileId,
        `taux d'expiration ${expired}/${recent.length} sur les dernières réservations`,
      );
    }
  }

  /** Job quotidien `doctor.trust-promotion` : promotion T1→T2 sur historique sain. */
  async promoteEligibleDoctors(now: Date = new Date()): Promise<number> {
    const since = new Date(now.getTime());
    since.setMonth(since.getMonth() - PROMOTION_WINDOW_MONTHS);

    const candidates = await this.prisma.doctorProfile.findMany({
      where: { trustLevel: 1, reservationSuspended: false },
      select: { id: true },
    });

    let promoted = 0;
    for (const candidate of candidates) {
      const [withdrawn, unresolvedFlags] = await Promise.all([
        this.prisma.reservation.count({
          where: {
            doctorId: candidate.id,
            status: ReservationStatus.WITHDRAWN,
            updatedAt: { gte: since },
          },
        }),
        this.prisma.reservationFlag.count({
          where: { resolvedAt: null, reservation: { doctorId: candidate.id } },
        }),
      ]);
      if (withdrawn >= PROMOTION_WITHDRAWN_MIN && unresolvedFlags === 0) {
        await this.prisma.$transaction([
          this.prisma.doctorProfile.update({
            where: { id: candidate.id },
            data: { trustLevel: 2 },
          }),
          this.prisma.verificationEvidence.create({
            data: {
              id: newId(),
              doctorId: candidate.id,
              kind: 'HISTORY_PROMOTION',
              notes: `Promotion automatique T2 : ${withdrawn} retraits honorés sur ${PROMOTION_WINDOW_MONTHS} mois, aucun signalement`,
              verifiedAt: now,
            },
          }),
        ]);
        promoted += 1;
        this.logger.log(`Médecin ${candidate.id} promu T2 (historique sain)`);
      }
    }
    return promoted;
  }

  /** Job quotidien `doctor.reverify` : rétrogradation T0 après échéance + 30 j de grâce (EF-M1-09). */
  async reverifySweep(now: Date = new Date()): Promise<number> {
    const deadline = new Date(now.getTime() - REVERIFY_GRACE_DAYS * 24 * 3600_000);
    const result = await this.prisma.doctorProfile.updateMany({
      where: { trustLevel: { gt: 0 }, reverifyDueAt: { not: null, lt: deadline } },
      data: { trustLevel: 0 },
    });
    if (result.count > 0) {
      this.logger.warn(`${result.count} médecin(s) rétrogradé(s) T0 (re-vérification expirée)`);
    }
    return result.count;
  }

  private async suspend(doctorProfileId: string, cause: string): Promise<void> {
    await this.prisma.doctorProfile.update({
      where: { id: doctorProfileId },
      data: { reservationSuspended: true },
    });
    // Lot B5 : notification admin + entrée d'audit dédiée.
    this.logger.warn(`Réservation suspendue pour le médecin ${doctorProfileId} — ${cause}`);
  }
}
