import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { redact } from './redact';

export interface AuditEntry {
  actorId?: string | null; // null/undefined = système
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}

/**
 * Journal d'audit append-only (EF-M5-01). L'immutabilité est garantie en base
 * par trigger ; ici on garantit la rédaction des secrets et la non-propagation
 * d'une panne d'audit HTTP (l'audit métier critique passe, lui, dans les
 * transactions via `logTx`).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Écriture directe (hors transaction) — les échecs sont journalisés, jamais propagés. */
  async log(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({ data: this.toData(entry) });
    } catch (error) {
      this.logger.error(
        `Échec d'écriture d'audit (${entry.action} ${entry.entity}/${entry.entityId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Écriture dans une transaction métier : l'audit fait partie de l'opération. */
  async logTx(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
    await tx.auditLog.create({ data: this.toData(entry) });
  }

  private toData(entry: AuditEntry): Prisma.AuditLogUncheckedCreateInput {
    return {
      id: newId(),
      actorId: entry.actorId ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before:
        entry.before === undefined
          ? Prisma.DbNull
          : (redact(entry.before) as Prisma.InputJsonValue),
      after:
        entry.after === undefined ? Prisma.DbNull : (redact(entry.after) as Prisma.InputJsonValue),
      ip: entry.ip ?? null,
    };
  }
}
