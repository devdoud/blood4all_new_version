import { Injectable, Logger } from '@nestjs/common';
import { DonorState, Prisma } from '@prisma/client';
import { newId } from '../../common/ids';
import { effectiveSendTime } from '../../domain/solicitation/solicitation';
import { PrismaService } from '../../prisma/prisma.service';

export type SolicitationKind = 'tension_alert' | 'reactivation';

const QUOTA_WINDOWS: Record<SolicitationKind, { windowDays: number; max: number }> = {
  // ENF-ETH-04 : au plus 2 alertes de tension par donneur et par mois (30 j, paramétrable).
  tension_alert: { windowDays: 30, max: 2 },
  // Relance de réactivation : espacée, cadence portée par le job hebdomadaire lui-même.
  reactivation: { windowDays: 90, max: 1 },
};

export interface SolicitationPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export interface SolicitationResult {
  solicited: string[];
  skipped: string[];
}

/**
 * Moteur de sollicitation central (plan §5.6, ENF-ETH-04). Point de passage
 * OBLIGATOIRE de toute notification de mobilisation (tension_alert,
 * reactivation) — jamais des notifications transactionnelles (confirmation de
 * réservation, rappel de RDV pris, impact), qui restent hors de ce moteur.
 *
 * N'envoie rien directement : décide qui est sollicitable et QUAND (immédiat
 * ou différé aux heures de silence), persiste la décision dans
 * `PendingSolicitation`, et journalise dans `SolicitationLog` — le dispatch
 * effectif est assuré par `PendingSolicitationDispatchService`.
 */
@Injectable()
export class SolicitationService {
  private readonly logger = new Logger(SolicitationService.name);

  constructor(private readonly prisma: PrismaService) {}

  async solicit(
    donorIds: string[],
    kind: SolicitationKind,
    payload: SolicitationPayload,
    now: Date = new Date(),
  ): Promise<SolicitationResult> {
    const solicited: string[] = [];
    const skipped: string[] = [];
    const quota = QUOTA_WINDOWS[kind];

    for (const donorId of new Set(donorIds)) {
      const donor = await this.prisma.donorProfile.findUnique({
        where: { id: donorId },
        select: { id: true, state: true, consentAlerts: true },
      });

      // 1. État terminal : jamais sollicité (Volet 2 §8.2).
      if (!donor || donor.state === DonorState.PERM_DEFERRED) {
        skipped.push(donorId);
        continue;
      }
      // 2. Consentement explicite au ciblage des alertes (ENF-ETH-05a).
      if (!donor.consentAlerts) {
        skipped.push(donorId);
        continue;
      }
      // 3. Plafond anti-fatigue (ENF-ETH-04) — compte les sollicitations DÉCIDÉES,
      //    y compris celles différées par le silence (pas seulement les dispatchées).
      const since = new Date(now.getTime() - quota.windowDays * 24 * 3600_000);
      const count = await this.prisma.solicitationLog.count({
        where: { donorId, kind, sentAt: { gte: since } },
      });
      if (count >= quota.max) {
        skipped.push(donorId);
        continue;
      }

      // 5. Heures de silence → report à 7h locale (plan §5.6 étape 5).
      const sendAt = effectiveSendTime(now);

      await this.prisma.$transaction([
        this.prisma.pendingSolicitation.create({
          data: {
            id: newId(),
            donorId,
            kind,
            title: payload.title,
            body: payload.body,
            data: payload.data as Prisma.InputJsonValue | undefined,
            sendAt,
          },
        }),
        // 7. Journal — écrit dès la décision, avant le dispatch effectif.
        this.prisma.solicitationLog.create({
          data: { id: newId(), donorId, kind },
        }),
      ]);
      solicited.push(donorId);
    }

    if (solicited.length > 0) {
      this.logger.log(`Sollicitation ${kind}: ${solicited.length} donneur(s) retenu(s), ${skipped.length} écarté(s)`);
    }
    return { solicited, skipped };
  }
}
