import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  AccountStatus,
  LotStatus,
  MovementType,
  Prisma,
  ReservationStatus,
  Role,
  UrgencyLevel,
} from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { withdrawShortCode } from '../../common/crypto';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { ConfigService } from '../../config/config.service';
import { nextState, ReservationAction } from '../../domain/reservation-fsm/reservation-fsm';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationTypes } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { QrService } from '../qr/qr.service';
import { AllocationService } from './allocation.service';
import { DoctorTrustService } from './doctor-trust.service';
import {
  CreateReservationDto,
  FlagReservationDto,
  ListReservationsQueryDto,
  WithdrawReservationDto,
} from './dto/reservation.dto';

const RESERVATION_INCLUDE = {
  items: true,
  events: { orderBy: { createdAt: 'asc' as const } },
  qrTokens: true,
  bank: { select: { id: true, name: true, address: true, phone: true, reservationTtlHours: true } },
  doctor: { select: { id: true, firstName: true, lastName: true, hospital: true } },
} satisfies Prisma.ReservationInclude;

type ReservationFull = Prisma.ReservationGetPayload<{ include: typeof RESERVATION_INCLUDE }>;

export interface ReservationView {
  id: string;
  status: ReservationStatus;
  patientName: string;
  patientAge: number;
  patientSex: string;
  service: string | null;
  product: string;
  bloodGroup: string;
  quantity: number;
  urgency: string;
  expiresAt: Date | null;
  refusalReason: string | null;
  createdAt: Date;
  bank: { id: string; name: string; address: string; phone: string };
  doctor: { id: string; firstName: string; lastName: string; hospital: string };
  items: { lotId: string; quantity: number }[];
  events: { from: ReservationStatus | null; to: ReservationStatus; at: Date }[];
  /** Présent uniquement pour le médecin propriétaire quand la réservation est CONFIRMED. */
  qr?: { jws: string; shortCode: string };
}

const SERIALIZATION_RETRIES = 3;

@Injectable()
export class ReservationsService {
  private readonly logger = new Logger(ReservationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly allocation: AllocationService,
    private readonly trust: DoctorTrustService,
    private readonly qrService: QrService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- Création (médecin T1+) ----------

  async create(user: AuthUser, dto: CreateReservationDto): Promise<ReservationView> {
    const doctor = user.doctor!;
    await this.trust.assertCanReserve(doctor);

    const bank = await this.prisma.bloodBank.findUnique({ where: { id: dto.bankId } });
    if (!bank || bank.status !== AccountStatus.ACTIVE) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Banque introuvable ou inactive.',
        HttpStatus.NOT_FOUND,
      );
    }

    const autoConfirm =
      dto.urgency === UrgencyLevel.IMMEDIATE_VITAL && this.trust.autoConfirmAllowed(doctor);
    const reservationId = newId();

    await this.withSerializableRetry(async (tx) => {
      const items = await this.allocation.allocateFefo(tx, {
        bankId: dto.bankId,
        product: dto.product,
        bloodGroup: dto.bloodGroup,
        quantity: dto.quantity,
      });

      const now = new Date();
      const pendingTtlMs = this.config.env.RESERVATION_PENDING_TTL_HOURS * 3600_000;
      await tx.reservation.create({
        data: {
          id: reservationId,
          doctorId: doctor.profileId,
          bankId: dto.bankId,
          patientName: dto.patientName,
          patientAge: dto.patientAge,
          patientSex: dto.patientSex,
          service: dto.service,
          product: dto.product,
          bloodGroup: dto.bloodGroup,
          quantity: dto.quantity,
          urgency: dto.urgency,
          status: ReservationStatus.PENDING,
          expiresAt: new Date(now.getTime() + pendingTtlMs),
          items: {
            create: items.map((item) => ({
              id: newId(),
              lotId: item.lotId,
              quantity: item.quantity,
            })),
          },
          events: {
            create: {
              id: newId(),
              fromStatus: null,
              toStatus: ReservationStatus.PENDING,
              actorId: user.id,
            },
          },
        },
      });

      if (autoConfirm) {
        // EF-M4-03 : urgence vitale immédiate + médecin T2 → confirmation automatique (acteur système).
        await this.applyConfirm(tx, reservationId, bank.reservationTtlHours, null);
      }
    });

    // EF-M6-01 : la banque est notifiée de toute nouvelle demande.
    await this.notifications.notifyBankStaff(dto.bankId, {
      type: NotificationTypes.RESERVATION_REQUESTED,
      title:
        dto.urgency === UrgencyLevel.IMMEDIATE_VITAL
          ? '🔴 Urgence vitale : réservation à préparer'
          : 'Nouvelle demande de réservation',
      body: `${dto.quantity} poche(s) ${dto.product} ${dto.bloodGroup} — ${
        autoConfirm ? 'confirmée automatiquement, retrait imminent' : 'à confirmer ou refuser'
      }.`,
      data: { reservationId },
    });

    return this.detail(user, reservationId);
  }

  // ---------- Transitions banque / médecin ----------

  async confirm(user: AuthUser, id: string): Promise<ReservationView> {
    const reservation = await this.loadForBank(user, id);
    this.assertTransition(reservation.status, 'CONFIRM');
    await this.prisma.$transaction(async (tx) => {
      await this.applyConfirm(tx, id, reservation.bank.reservationTtlHours, user.id);
    });
    // Type critique : repli SMS si le push échoue (EF-M6-02).
    await this.notifications.notifyDoctorByProfile(reservation.doctorId, {
      type: NotificationTypes.RESERVATION_CONFIRMED,
      title: 'Réservation confirmée',
      body: `${reservation.bank.name} a confirmé ${reservation.quantity} poche(s) ${reservation.product} ${reservation.bloodGroup}. Présentez le QR au retrait (validité ${reservation.bank.reservationTtlHours} h).`,
      data: { reservationId: id },
    });
    return this.detail(user, id);
  }

  async refuse(user: AuthUser, id: string, reason: string): Promise<ReservationView> {
    const reservation = await this.loadForBank(user, id);
    const next = this.assertTransition(reservation.status, 'REFUSE');
    await this.transitionTo(id, reservation.status, next, user.id, { refusalReason: reason });
    await this.notifications.notifyDoctorByProfile(reservation.doctorId, {
      type: NotificationTypes.RESERVATION_REFUSED,
      title: 'Réservation refusée',
      body: `${reservation.bank.name} a refusé votre demande. Motif : ${reason}`,
      data: { reservationId: id },
    });
    return this.detail(user, id);
  }

  async cancel(user: AuthUser, id: string): Promise<ReservationView> {
    const reservation = await this.loadOwned(user, id);
    const next = this.assertTransition(reservation.status, 'CANCEL');
    await this.transitionTo(id, reservation.status, next, user.id);
    await this.notifications.notifyBankStaff(reservation.bankId, {
      type: NotificationTypes.RESERVATION_CANCELLED,
      title: 'Réservation annulée par le médecin',
      body: `${reservation.quantity} poche(s) ${reservation.product} ${reservation.bloodGroup} libérée(s).`,
      data: { reservationId: id },
    });
    return this.detail(user, id);
  }

  /**
   * Retrait physique (EF-M4-07) : re-vérifie le QR, consomme le jeton de façon
   * ATOMIQUE (anti-rejeu), décrémente le stock physique et journalise.
   */
  async withdraw(
    user: AuthUser,
    id: string,
    dto: WithdrawReservationDto,
  ): Promise<ReservationView> {
    const reservation = await this.loadForBank(user, id);
    const token = await this.resolveQrToken(id, dto);
    this.assertTransition(reservation.status, 'WITHDRAW');
    if (reservation.expiresAt && reservation.expiresAt < new Date()) {
      throw new AppException(
        ErrorCodes.INVALID_TRANSITION,
        'Cette réservation a expiré : le stock a été libéré. Le retrait est impossible.',
        HttpStatus.CONFLICT,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // Anti-rejeu atomique : un seul retrait peut consommer le jeton (plan §5.5).
      const consumed = await tx.qrToken.updateMany({
        where: { id: token.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (consumed.count === 0) {
        throw new AppException(
          ErrorCodes.CONFLICT,
          'Ce QR a déjà été utilisé : les poches ont déjà été retirées.',
          HttpStatus.CONFLICT,
        );
      }

      for (const item of reservation.items) {
        const decremented = await tx.stockLot.updateMany({
          where: { id: item.lotId, quantity: { gte: item.quantity } },
          data: { quantity: { decrement: item.quantity } },
        });
        if (decremented.count === 0) {
          throw new AppException(
            ErrorCodes.CONFLICT,
            'Incohérence de stock détectée : retrait impossible. Contactez le support.',
            HttpStatus.CONFLICT,
          );
        }
        await tx.stockMovement.create({
          data: {
            id: newId(),
            lotId: item.lotId,
            type: MovementType.RESERVATION_WITHDRAWAL,
            delta: -item.quantity,
            reason: `Retrait réservation ${reservation.id}`,
            actorId: user.id,
          },
        });
        await tx.stockLot.updateMany({
          where: { id: item.lotId, quantity: 0, status: LotStatus.AVAILABLE },
          data: { status: LotStatus.DEPLETED },
        });
      }

      await tx.reservation.update({
        where: { id },
        data: { status: ReservationStatus.WITHDRAWN },
      });
      await tx.reservationEvent.create({
        data: {
          id: newId(),
          reservationId: id,
          fromStatus: ReservationStatus.CONFIRMED,
          toStatus: ReservationStatus.WITHDRAWN,
          actorId: user.id,
        },
      });
    });

    await this.notifications.notifyDoctorByProfile(reservation.doctorId, {
      type: NotificationTypes.RESERVATION_WITHDRAWN,
      title: 'Poches retirées',
      body: `Le retrait de ${reservation.quantity} poche(s) ${reservation.product} ${reservation.bloodGroup} a été confirmé par ${reservation.bank.name}.`,
      data: { reservationId: id },
    });

    return this.detail(user, id);
  }

  /** Signalement d'anomalie par la banque (EF-M1-10). */
  async flag(user: AuthUser, id: string, dto: FlagReservationDto): Promise<{ message: string }> {
    const reservation = await this.loadForBank(user, id);
    await this.trust.recordFlag(
      { id: reservation.id, doctorId: reservation.doctorId },
      user.bank!.bankId,
      user.id,
      dto.reason,
    );
    return { message: 'Signalement enregistré. Il sera instruit sous 24 h.' };
  }

  // ---------- Lectures ----------

  async list(user: AuthUser, query: ListReservationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.ReservationWhereInput =
      user.role === Role.DOCTOR
        ? { doctorId: user.doctor!.profileId, status: query.status }
        : { bankId: user.bank!.bankId, status: query.status };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.reservation.findMany({
        where,
        include: RESERVATION_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.reservation.count({ where }),
    ]);
    const data = rows.map((row) => this.toView(user, row));
    return { data, meta: { page, limit, total } };
  }

  async detail(user: AuthUser, id: string): Promise<ReservationView> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id },
      include: RESERVATION_INCLUDE,
    });
    if (!reservation) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Réservation introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    this.assertCanRead(user, reservation);
    return this.toView(user, reservation);
  }

  // ---------- Interne ----------

  private async applyConfirm(
    tx: Prisma.TransactionClient,
    reservationId: string,
    ttlHours: number,
    actorId: string | null,
  ): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlHours * 3600_000);
    await tx.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.CONFIRMED, expiresAt },
    });
    await tx.qrToken.create({
      data: { id: newId(), reservationId, shortCode: withdrawShortCode() },
    });
    await tx.reservationEvent.create({
      data: {
        id: newId(),
        reservationId,
        fromStatus: ReservationStatus.PENDING,
        toStatus: ReservationStatus.CONFIRMED,
        actorId,
      },
    });
  }

  private async transitionTo(
    id: string,
    from: ReservationStatus,
    to: ReservationStatus,
    actorId: string | null,
    extra: Prisma.ReservationUpdateInput = {},
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.reservation.update({ where: { id }, data: { status: to, ...extra } }),
      this.prisma.reservationEvent.create({
        data: { id: newId(), reservationId: id, fromStatus: from, toStatus: to, actorId },
      }),
    ]);
  }

  private assertTransition(
    current: ReservationStatus,
    action: ReservationAction,
  ): ReservationStatus {
    const next = nextState(current, action);
    if (!next) {
      throw new AppException(
        ErrorCodes.INVALID_TRANSITION,
        `Action impossible : la réservation est au statut ${current}.`,
        HttpStatus.CONFLICT,
        { current, action },
      );
    }
    return next;
  }

  private async resolveQrToken(reservationId: string, dto: WithdrawReservationDto) {
    if (!dto.jws && !dto.shortCode) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'Fournissez le QR scanné ou le code de secours.',
        HttpStatus.BAD_REQUEST,
      );
    }
    let token: { id: string; reservationId: string } | null = null;
    if (dto.jws) {
      const payload = this.qrService.decode(dto.jws);
      if (!payload) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          'QR falsifié ou illisible : signature invalide.',
          HttpStatus.BAD_REQUEST,
        );
      }
      token = await this.prisma.qrToken.findUnique({ where: { id: payload.jti } });
    } else if (dto.shortCode) {
      token = await this.prisma.qrToken.findUnique({
        where: { shortCode: dto.shortCode.toUpperCase() },
      });
    }
    if (!token || token.reservationId !== reservationId) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Ce code ne correspond pas à cette réservation.',
        HttpStatus.NOT_FOUND,
      );
    }
    return token;
  }

  private async loadForBank(user: AuthUser, id: string): Promise<ReservationFull> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id },
      include: RESERVATION_INCLUDE,
    });
    if (!reservation) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Réservation introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (!user.bank || reservation.bankId !== user.bank.bankId) {
      this.logger.warn(`ACCESS_DENIED user=${user.id} reservation=${id}`);
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        'Cette réservation concerne une autre banque.',
        HttpStatus.FORBIDDEN,
      );
    }
    return reservation;
  }

  private async loadOwned(user: AuthUser, id: string): Promise<ReservationFull> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id },
      include: RESERVATION_INCLUDE,
    });
    if (!reservation) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Réservation introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (!user.doctor || reservation.doctorId !== user.doctor.profileId) {
      this.logger.warn(`ACCESS_DENIED user=${user.id} reservation=${id}`);
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        'Vous ne pouvez agir que sur vos propres réservations.',
        HttpStatus.FORBIDDEN,
      );
    }
    return reservation;
  }

  private assertCanRead(user: AuthUser, reservation: ReservationFull): void {
    const isOwnerDoctor = user.doctor && reservation.doctorId === user.doctor.profileId;
    const isBank = user.bank && reservation.bankId === user.bank.bankId;
    if (!isOwnerDoctor && !isBank && user.role !== Role.ADMIN) {
      this.logger.warn(`ACCESS_DENIED user=${user.id} reservation=${reservation.id}`);
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        "Vous n'avez pas accès à cette réservation.",
        HttpStatus.FORBIDDEN,
      );
    }
  }

  private toView(user: AuthUser, reservation: ReservationFull): ReservationView {
    const view: ReservationView = {
      id: reservation.id,
      status: reservation.status,
      patientName: reservation.patientName,
      patientAge: reservation.patientAge,
      patientSex: reservation.patientSex,
      service: reservation.service,
      product: reservation.product,
      bloodGroup: reservation.bloodGroup,
      quantity: reservation.quantity,
      urgency: reservation.urgency,
      expiresAt: reservation.expiresAt,
      refusalReason: reservation.refusalReason,
      createdAt: reservation.createdAt,
      bank: {
        id: reservation.bank.id,
        name: reservation.bank.name,
        address: reservation.bank.address,
        phone: reservation.bank.phone,
      },
      doctor: reservation.doctor,
      items: reservation.items.map((item) => ({ lotId: item.lotId, quantity: item.quantity })),
      events: reservation.events.map((event) => ({
        from: event.fromStatus,
        to: event.toStatus,
        at: event.createdAt,
      })),
    };

    // Le QR n'est remis qu'au médecin propriétaire, pour une réservation CONFIRMED (EF-M4-05).
    const isOwnerDoctor = user.doctor && reservation.doctorId === user.doctor.profileId;
    const activeToken = reservation.qrTokens.find((token) => !token.usedAt);
    if (
      isOwnerDoctor &&
      reservation.status === ReservationStatus.CONFIRMED &&
      activeToken &&
      reservation.expiresAt
    ) {
      view.qr = {
        jws: this.qrService.sign(activeToken.id, reservation.id, reservation.expiresAt),
        shortCode: activeToken.shortCode,
      };
    }
    return view;
  }

  /** Transaction sérialisable avec retry sur conflit de sérialisation (P2034). */
  private async withSerializableRetry<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(fn, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        const retriable =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
        if (!retriable || attempt >= SERIALIZATION_RETRIES) {
          throw error;
        }
        this.logger.debug(`Conflit de sérialisation, tentative ${attempt + 1}`);
      }
    }
  }
}
