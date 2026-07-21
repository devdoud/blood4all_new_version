import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AccountStatus, LotStatus, Prisma, ProductConfig, Role } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationTypes } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AddEvidenceDto,
  ListPendingQueryDto,
  PutProductConfigDto,
  REQUIRED_EVIDENCE_FOR_APPROVAL,
  ResolveFlagDto,
  SetTrustDto,
} from './dto/admin.dto';

const REVERIFY_AFTER_DAYS = 365; // EF-M1-09 : re-vérification annuelle

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- File de validation (EF-M8-01) ----------

  async listPending(query: ListPendingQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.UserWhereInput = {
      status: AccountStatus.PENDING_VALIDATION,
      role: query.role ?? { in: [Role.DOCTOR, Role.BANK_MANAGER] },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: {
          doctorProfile: { include: { evidences: true } },
          bankStaff: { include: { bank: true } },
        },
        orderBy: { createdAt: 'asc' }, // les plus anciens d'abord (SLA 48 h)
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    const data = rows.map((user) => ({
      userId: user.id,
      role: user.role,
      email: user.email,
      phone: user.phone,
      requestedAt: user.createdAt,
      doctor: user.doctorProfile
        ? {
            profileId: user.doctorProfile.id,
            firstName: user.doctorProfile.firstName,
            lastName: user.doctorProfile.lastName,
            hospital: user.doctorProfile.hospital,
            nationalOrderNo: user.doctorProfile.nationalOrderNo,
            credentialFileUrl: user.doctorProfile.credentialFileUrl,
            evidences: user.doctorProfile.evidences.map((evidence) => ({
              kind: evidence.kind,
              verifiedBy: evidence.verifiedBy,
              verifiedAt: evidence.verifiedAt,
              notes: evidence.notes,
            })),
            missingEvidences: REQUIRED_EVIDENCE_FOR_APPROVAL.filter(
              (kind) => !user.doctorProfile!.evidences.some((e) => e.kind === kind),
            ),
          }
        : null,
      bank: user.bankStaff
        ? {
            id: user.bankStaff.bank.id,
            name: user.bankStaff.bank.name,
            address: user.bankStaff.bank.address,
            licenseFileUrl: user.bankStaff.bank.licenseFileUrl,
          }
        : null,
    }));
    return { data, meta: { page, limit, total } };
  }

  /**
   * Activation d'un compte professionnel. Pour un médecin, la checklist A.4
   * doit être complète (chaque coche = VerificationEvidence signée) — c'est le
   * passage T0 → T1. Pour une banque, l'établissement est activé avec le compte.
   */
  async approveAccount(admin: AuthUser, userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { doctorProfile: { include: { evidences: true } }, bankStaff: true },
    });
    if (!user || user.status !== AccountStatus.PENDING_VALIDATION) {
      throw new AppException(
        ErrorCodes.CONFLICT,
        "Ce compte n'est pas en attente de validation.",
        HttpStatus.CONFLICT,
      );
    }

    if (user.role === Role.DOCTOR && user.doctorProfile) {
      const missing = REQUIRED_EVIDENCE_FOR_APPROVAL.filter(
        (kind) => !user.doctorProfile!.evidences.some((e) => e.kind === kind),
      );
      if (missing.length > 0) {
        throw new AppException(
          ErrorCodes.CONFLICT,
          `Checklist de vérification incomplète (annexe A.4). Coches manquantes : ${missing.join(', ')}.`,
          HttpStatus.CONFLICT,
          { missing },
        );
      }
      await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: userId },
          data: { status: AccountStatus.ACTIVE },
        }),
        this.prisma.doctorProfile.update({
          where: { id: user.doctorProfile.id },
          data: {
            trustLevel: Math.max(user.doctorProfile.trustLevel, 1),
            reverifyDueAt: new Date(Date.now() + REVERIFY_AFTER_DAYS * 24 * 3600_000),
          },
        }),
      ]);
    } else if (user.role === Role.BANK_MANAGER && user.bankStaff) {
      await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: userId },
          data: { status: AccountStatus.ACTIVE },
        }),
        this.prisma.bloodBank.update({
          where: { id: user.bankStaff.bankId },
          data: { status: AccountStatus.ACTIVE },
        }),
      ]);
    } else {
      throw new AppException(
        ErrorCodes.CONFLICT,
        'Seuls les comptes médecin et banque passent par la validation.',
        HttpStatus.CONFLICT,
      );
    }

    this.logger.log(`Compte approuvé: ${userId} (${user.role}) par admin ${admin.id}`);
    await this.notifications.notifyUser(userId, {
      type: NotificationTypes.ACCOUNT_APPROVED,
      title: 'Compte activé',
      body:
        user.role === Role.DOCTOR
          ? 'Votre compte médecin est vérifié : la recherche et la réservation de sang sont désormais accessibles.'
          : 'Votre banque de sang est activée : vous pouvez gérer votre stock et recevoir des réservations.',
    });
    return { message: 'Compte activé.' };
  }

  async rejectAccount(admin: AuthUser, userId: string, reason: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { bankStaff: true },
    });
    if (!user || user.status !== AccountStatus.PENDING_VALIDATION) {
      throw new AppException(
        ErrorCodes.CONFLICT,
        "Ce compte n'est pas en attente de validation.",
        HttpStatus.CONFLICT,
      );
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: AccountStatus.REJECTED },
      }),
      ...(user.bankStaff
        ? [
            this.prisma.bloodBank.update({
              where: { id: user.bankStaff.bankId },
              data: { status: AccountStatus.REJECTED },
            }),
          ]
        : []),
    ]);

    this.logger.warn(`Compte rejeté: ${userId} par admin ${admin.id} — ${reason}`);
    // Le refus est motivé et notifié (EF-M1-02) — remis par SMS en production,
    // le compte rejeté ne pouvant plus se connecter à l'application.
    await this.notifications.notifyUser(userId, {
      type: NotificationTypes.ACCOUNT_REJECTED,
      title: 'Inscription refusée',
      body: `Votre demande a été refusée. Motif : ${reason}. Vous pouvez soumettre un nouveau dossier avec des pièces complémentaires.`,
    });
    return { message: 'Compte rejeté.' };
  }

  // ---------- Vérification médecin (annexe A.4) ----------

  async getDoctorVerification(profileId: string) {
    const profile = await this.prisma.doctorProfile.findUnique({
      where: { id: profileId },
      include: {
        user: { select: { id: true, email: true, phone: true, status: true } },
        evidences: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!profile) {
      throw new AppException(ErrorCodes.NOT_FOUND, 'Médecin introuvable.', HttpStatus.NOT_FOUND);
    }
    const unresolvedFlags = await this.prisma.reservationFlag.count({
      where: { reservation: { doctorId: profileId }, resolvedAt: null },
    });
    return {
      profileId: profile.id,
      user: profile.user,
      firstName: profile.firstName,
      lastName: profile.lastName,
      hospital: profile.hospital,
      nationalOrderNo: profile.nationalOrderNo,
      credentialFileUrl: profile.credentialFileUrl,
      trustLevel: profile.trustLevel,
      reservationSuspended: profile.reservationSuspended,
      reverifyDueAt: profile.reverifyDueAt,
      evidences: profile.evidences,
      missingEvidences: REQUIRED_EVIDENCE_FOR_APPROVAL.filter(
        (kind) => !profile.evidences.some((e) => e.kind === kind),
      ),
      unresolvedFlags,
    };
  }

  /** Une coche de la checklist : preuve signée par l'admin vérificateur. */
  async addEvidence(admin: AuthUser, profileId: string, dto: AddEvidenceDto) {
    const profile = await this.prisma.doctorProfile.findUnique({ where: { id: profileId } });
    if (!profile) {
      throw new AppException(ErrorCodes.NOT_FOUND, 'Médecin introuvable.', HttpStatus.NOT_FOUND);
    }
    return this.prisma.verificationEvidence.create({
      data: {
        id: newId(),
        doctorId: profileId,
        kind: dto.kind,
        notes: dto.notes,
        fileUrl: dto.fileUrl,
        verifiedBy: admin.id,
        verifiedAt: new Date(),
      },
    });
  }

  /** Promotion/rétrogradation manuelle motivée + levée/pose de suspension (annexe A.3/A.6). */
  async setTrust(admin: AuthUser, profileId: string, dto: SetTrustDto) {
    const profile = await this.prisma.doctorProfile.findUnique({ where: { id: profileId } });
    if (!profile) {
      throw new AppException(ErrorCodes.NOT_FOUND, 'Médecin introuvable.', HttpStatus.NOT_FOUND);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.verificationEvidence.create({
        data: {
          id: newId(),
          doctorId: profileId,
          kind: 'MANUAL_TRUST_CHANGE',
          notes: `T${profile.trustLevel} → T${dto.level}${
            dto.reservationSuspended !== undefined
              ? ` ; suspension: ${dto.reservationSuspended ? 'posée' : 'levée'}`
              : ''
          } — ${dto.reason}`,
          verifiedBy: admin.id,
          verifiedAt: new Date(),
        },
      });
      return tx.doctorProfile.update({
        where: { id: profileId },
        data: {
          trustLevel: dto.level,
          ...(dto.reservationSuspended !== undefined
            ? { reservationSuspended: dto.reservationSuspended }
            : {}),
        },
      });
    });
    return {
      profileId: updated.id,
      trustLevel: updated.trustLevel,
      reservationSuspended: updated.reservationSuspended,
    };
  }

  // ---------- Signalements (EF-M1-10) ----------

  async listFlags(resolved: boolean, page: number, limit: number) {
    const where: Prisma.ReservationFlagWhereInput = resolved
      ? { resolvedAt: { not: null } }
      : { resolvedAt: null };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.reservationFlag.findMany({
        where,
        include: {
          reservation: {
            select: {
              id: true,
              status: true,
              product: true,
              bloodGroup: true,
              quantity: true,
              doctor: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  trustLevel: true,
                  reservationSuspended: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.reservationFlag.count({ where }),
    ]);
    return { data, meta: { page, limit, total } };
  }

  async resolveFlag(admin: AuthUser, flagId: string, dto: ResolveFlagDto) {
    const flag = await this.prisma.reservationFlag.findUnique({ where: { id: flagId } });
    if (!flag) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Signalement introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (flag.resolvedAt) {
      throw new AppException(
        ErrorCodes.CONFLICT,
        'Ce signalement est déjà instruit.',
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.reservationFlag.update({
      where: { id: flagId },
      data: {
        resolvedAt: new Date(),
        reason: dto.note ? `${flag.reason} — Instruction: ${dto.note}` : flag.reason,
      },
    });
    this.logger.log(`Signalement ${flagId} instruit par admin ${admin.id}`);
    return {
      message:
        'Signalement instruit. Utilisez la gestion de confiance pour lever une éventuelle suspension.',
    };
  }

  // ---------- Statistiques (EF-M8-02) ----------

  async stats() {
    const since30d = new Date(Date.now() - 30 * 24 * 3600_000);
    const [
      usersByRoleStatus,
      reservations30d,
      stockByGroup,
      pendingAccounts,
      unresolvedFlags,
      activeBanks,
    ] = await Promise.all([
      this.prisma.user.groupBy({ by: ['role', 'status'], _count: { _all: true } }),
      this.prisma.reservation.groupBy({
        by: ['status'],
        where: { createdAt: { gte: since30d } },
        _count: { _all: true },
      }),
      this.prisma.stockLot.groupBy({
        by: ['bloodGroup'],
        where: { status: LotStatus.AVAILABLE, expiresAt: { gt: new Date() } },
        _sum: { quantity: true },
      }),
      this.prisma.user.count({ where: { status: AccountStatus.PENDING_VALIDATION } }),
      this.prisma.reservationFlag.count({ where: { resolvedAt: null } }),
      this.prisma.bloodBank.count({ where: { status: AccountStatus.ACTIVE } }),
    ]);

    return {
      users: usersByRoleStatus.map((row) => ({
        role: row.role,
        status: row.status,
        count: row._count._all,
      })),
      reservationsLast30Days: reservations30d.map((row) => ({
        status: row.status,
        count: row._count._all,
      })),
      stockByGroup: stockByGroup.map((row) => ({
        bloodGroup: row.bloodGroup,
        units: row._sum.quantity ?? 0,
      })),
      pendingAccounts,
      unresolvedFlags,
      activeBanks,
    };
  }

  // ---------- Référentiels (EF-M8-04) ----------

  getReferentials(): Promise<ProductConfig[]> {
    return this.prisma.productConfig.findMany({ orderBy: { product: 'asc' } });
  }

  async putProductConfig(dto: PutProductConfigDto): Promise<ProductConfig[]> {
    await this.prisma.$transaction(
      dto.items.map((item) =>
        this.prisma.productConfig.update({
          where: { product: item.product },
          data: { shelfLifeDays: item.shelfLifeDays, label: item.label },
        }),
      ),
    );
    return this.getReferentials();
  }
}
