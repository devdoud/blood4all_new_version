import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AlertStatus, DonorState, Prisma, TensionAlert } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { canDonateNow, effectiveEligibleAt } from '../../domain/eligibility/eligibility';
import { PrismaService } from '../../prisma/prisma.service';
import { AppointmentsService } from '../appointments/appointments.service';
import { NotificationTypes } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { ThresholdBreach } from '../stock/jobs/threshold-check.service';
import { SolicitationService } from '../solicitation/solicitation.service';
import { CreateTensionAlertDto, RespondTensionAlertDto } from './dto/tension-alert.dto';

const DAY_MS = 24 * 3600_000;
const ALERT_VALIDITY_DAYS = 7;
const SOON_WINDOW_DAYS = 30; // EF-M9-02 : « proche de leur date d'éligibilité »
const ARBITRATION_WINDOW_MS = 24 * 3600_000; // fenêtre glissante « aujourd'hui » (EF-M9-03)

interface GeoCandidate {
  id: string;
  state: DonorState;
  next_eligible_at: Date | null;
  deferred_until: Date | null;
}

@Injectable()
export class TensionAlertsService {
  private readonly logger = new Logger(TensionAlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly solicitation: SolicitationService,
    private readonly notifications: NotificationsService,
    private readonly appointments: AppointmentsService,
  ) {}

  // ---------- Déclenchement (EF-M9-01) ----------

  /** Auto : appelé par le job de balayage des seuils (stock module). */
  async findOrCreateForBreach(breach: ThresholdBreach, now: Date = new Date()): Promise<TensionAlert> {
    const targetUnits = Math.max(1, breach.minUnits - breach.available);
    const existing = await this.prisma.tensionAlert.findFirst({
      where: {
        bankId: breach.bankId,
        product: breach.product,
        bloodGroup: breach.bloodGroup,
        status: AlertStatus.ACTIVE,
      },
    });
    if (existing) {
      return this.prisma.tensionAlert.update({
        where: { id: existing.id },
        data: { targetUnits, expiresAt: new Date(now.getTime() + ALERT_VALIDITY_DAYS * DAY_MS) },
      });
    }
    return this.prisma.tensionAlert.create({
      data: {
        id: newId(),
        bankId: breach.bankId,
        product: breach.product,
        bloodGroup: breach.bloodGroup,
        targetUnits,
        expiresAt: new Date(now.getTime() + ALERT_VALIDITY_DAYS * DAY_MS),
      },
    });
  }

  /** Manuel : banque ou admin (EF-M9-01). */
  async createManual(actor: AuthUser, dto: CreateTensionAlertDto): Promise<TensionAlert> {
    if (actor.role !== 'ADMIN' && (!actor.bank || actor.bank.bankId !== dto.bankId)) {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        'Vous ne pouvez déclencher une alerte que pour votre propre banque.',
        HttpStatus.FORBIDDEN,
      );
    }
    const bank = await this.prisma.bloodBank.findUnique({ where: { id: dto.bankId } });
    if (!bank) {
      throw new AppException(ErrorCodes.NOT_FOUND, 'Banque introuvable.', HttpStatus.NOT_FOUND);
    }
    const alert = await this.prisma.tensionAlert.create({
      data: {
        id: newId(),
        bankId: dto.bankId,
        product: dto.product,
        bloodGroup: dto.bloodGroup,
        targetUnits: dto.targetUnits,
        radiusKm: dto.radiusKm ?? 25,
        expiresAt: new Date(Date.now() + ALERT_VALIDITY_DAYS * DAY_MS),
      },
    });
    await this.notifyCandidates(alert.id);
    return alert;
  }

  // ---------- Ciblage et sollicitation (EF-M9-02/03) ----------

  /**
   * Sélectionne les donneurs candidats (groupe exact, rayon, consentement),
   * les répartit entre « éligibles maintenant » et « éligibles bientôt »
   * (EF-M9-02), applique l'arbitrage (EF-M9-03) puis délègue au moteur central.
   */
  async notifyCandidates(
    alertId: string,
    now: Date = new Date(),
  ): Promise<{ eligibleNow: number; eligibleSoon: number; arbitrated: number }> {
    const alert = await this.prisma.tensionAlert.findUnique({
      where: { id: alertId },
      include: { bank: true },
    });
    if (!alert || alert.status !== AlertStatus.ACTIVE) {
      return { eligibleNow: 0, eligibleSoon: 0, arbitrated: 0 };
    }

    const radiusM = alert.radiusKm * 1000;
    const candidates = await this.prisma.$queryRaw<GeoCandidate[]>(Prisma.sql`
      SELECT dp.id, dp.state::text AS state, dp."nextEligibleAt" AS next_eligible_at,
             dp."deferredUntil" AS deferred_until
      FROM "DonorProfile" dp
      WHERE dp."consentAlerts" = true
        AND dp.state::text != 'PERM_DEFERRED'
        AND dp.latitude IS NOT NULL AND dp.longitude IS NOT NULL
        AND (dp."confirmedGroup"::text = ${alert.bloodGroup}
             OR (dp."confirmedGroup" IS NULL AND dp."declaredGroup"::text = ${alert.bloodGroup}))
        AND ST_DWithin(
          ST_SetSRID(ST_MakePoint(dp.longitude, dp.latitude), 4326)::geography,
          ST_SetSRID(ST_MakePoint(${alert.bank.longitude}, ${alert.bank.latitude}), 4326)::geography,
          ${radiusM}
        )
    `);

    if (candidates.length === 0) {
      return { eligibleNow: 0, eligibleSoon: 0, arbitrated: 0 };
    }

    // Déjà couverts POUR CETTE ALERTE : le job périodique rappelle notifyCandidates
    // toutes les 15 min tant que le breach persiste — sans ce filtre, chaque passage
    // re-solliciterait les mêmes donneurs et épuiserait leur quota mensuel en heures.
    const alreadyCoveredIds = new Set(
      (
        await this.prisma.tensionAlertSolicitation.findMany({
          where: { tensionAlertId: alertId, donorId: { in: candidates.map((c) => c.id) } },
          select: { donorId: true },
        })
      ).map((r) => r.donorId),
    );

    // Arbitrage (EF-M9-03) : écarter les donneurs déjà sollicités (24 h) pour une
    // AUTRE alerte au moins aussi critique — la plus critique gagne.
    const arbitratedIds = new Set(
      (
        await this.prisma.$queryRaw<{ donorId: string }[]>(Prisma.sql`
        SELECT DISTINCT tas."donorId"
        FROM "TensionAlertSolicitation" tas
        JOIN "TensionAlert" ta ON ta.id = tas."tensionAlertId"
        WHERE tas."donorId" = ANY(${candidates.map((c) => c.id)})
          AND tas."tensionAlertId" != ${alertId}
          AND ta.status::text = 'ACTIVE'
          AND ta."targetUnits" >= ${alert.targetUnits}
          AND tas."sentAt" >= ${new Date(now.getTime() - ARBITRATION_WINDOW_MS)}
      `)
      ).map((r) => r.donorId),
    );

    const soonCutoff = new Date(now.getTime() + SOON_WINDOW_DAYS * DAY_MS);
    const eligibleNow: string[] = [];
    const eligibleSoon: string[] = [];
    for (const candidate of candidates) {
      if (alreadyCoveredIds.has(candidate.id) || arbitratedIds.has(candidate.id)) continue;
      const effective = effectiveEligibleAt(candidate.next_eligible_at, candidate.deferred_until, now);
      if (canDonateNow(effective, now)) {
        eligibleNow.push(candidate.id);
      } else if (effective && effective <= soonCutoff) {
        eligibleSoon.push(candidate.id);
      }
    }

    const objective = `${alert.targetUnits} poche(s) ${alert.product} ${alert.bloodGroup} recherchée(s)`;
    const [nowResult, soonResult] = await Promise.all([
      eligibleNow.length > 0
        ? this.solicitation.solicit(
            eligibleNow,
            'tension_alert',
            {
              title: 'Besoin urgent de votre groupe sanguin',
              body: `${alert.bank.name} recherche votre groupe : ${objective}. Venez donner dès que possible.`,
              data: { alertId },
            },
            now,
          )
        : Promise.resolve({ solicited: [], skipped: [] }),
      eligibleSoon.length > 0
        ? this.solicitation.solicit(
            eligibleSoon,
            'tension_alert',
            {
              title: 'Vous pourrez bientôt aider',
              body: `${alert.bank.name} a besoin de votre groupe (${objective}). Vous serez de nouveau éligible prochainement — nous vous recontacterons.`,
              data: { alertId },
            },
            now,
          )
        : Promise.resolve({ solicited: [], skipped: [] }),
    ]);

    const actuallySolicited = [...nowResult.solicited, ...soonResult.solicited];
    if (actuallySolicited.length > 0) {
      await this.prisma.tensionAlertSolicitation.createMany({
        data: actuallySolicited.map((donorId) => ({
          id: newId(),
          tensionAlertId: alertId,
          donorId,
        })),
        skipDuplicates: true,
      });
    }

    this.logger.log(
      `Alerte ${alertId}: ${nowResult.solicited.length} sollicité(s) maintenant, ${soonResult.solicited.length} bientôt, ${arbitratedIds.size} écarté(s) par arbitrage`,
    );
    return {
      eligibleNow: nowResult.solicited.length,
      eligibleSoon: soonResult.solicited.length,
      arbitrated: arbitratedIds.size,
    };
  }

  // ---------- Réponse du donneur (EF-M9-04) ----------

  async respond(user: AuthUser, alertId: string, dto: RespondTensionAlertDto) {
    const alert = await this.prisma.tensionAlert.findUnique({ where: { id: alertId } });
    if (!alert || alert.status !== AlertStatus.ACTIVE) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Cette alerte est introuvable ou n’est plus active.',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.appointments.create(user, {
      bankId: alert.bankId,
      slotAt: dto.slotAt,
      origin: 'alert',
      tensionAlertId: alert.id,
    });
  }

  // ---------- Lecture ----------

  async listActiveForDonor(donorProfileId: string): Promise<TensionAlert[]> {
    const donor = await this.prisma.donorProfile.findUniqueOrThrow({ where: { id: donorProfileId } });
    const group = donor.confirmedGroup ?? donor.declaredGroup;
    if (!group || donor.latitude === null || donor.longitude === null) {
      return [];
    }
    return this.prisma.$queryRaw<TensionAlert[]>(Prisma.sql`
      SELECT ta.* FROM "TensionAlert" ta
      JOIN "BloodBank" b ON b.id = ta."bankId"
      WHERE ta.status::text = 'ACTIVE'
        AND ta."bloodGroup"::text = ${group}
        AND ST_DWithin(
          ST_SetSRID(ST_MakePoint(b.longitude, b.latitude), 4326)::geography,
          ST_SetSRID(ST_MakePoint(${donor.longitude}, ${donor.latitude}), 4326)::geography,
          ta."radiusKm" * 1000
        )
      ORDER BY ta."createdAt" DESC
    `);
  }

  async listForAdmin(status?: AlertStatus): Promise<TensionAlert[]> {
    return this.prisma.tensionAlert.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  // ---------- Clôture (EF-M9-06) — utilisé par le job de résolution ----------

  async resolveAndThank(alertId: string, now: Date): Promise<void> {
    const alert = await this.prisma.tensionAlert.update({
      where: { id: alertId },
      data: { status: AlertStatus.RESOLVED, resolvedAt: now },
    });
    const solicited = await this.prisma.tensionAlertSolicitation.findMany({
      where: { tensionAlertId: alertId },
      include: { donor: { select: { userId: true, smsOnly: true, phone: true } } },
    });
    // Remerciement transactionnel (réponse à leur propre action) : hors moteur
    // de sollicitation, ne consomme aucun quota (§5.6 introduction).
    for (const entry of solicited) {
      if (entry.donor.userId) {
        await this.notifications.notifyUser(entry.donor.userId, {
          type: NotificationTypes.TENSION_ALERT_RESOLVED,
          title: 'Objectif atteint, merci !',
          body: `Grâce à votre mobilisation, le besoin en ${alert.product} ${alert.bloodGroup} est couvert.`,
          data: { alertId },
        });
      }
    }
  }
}
