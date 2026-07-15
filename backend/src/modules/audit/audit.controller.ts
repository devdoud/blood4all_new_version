import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLog, Role } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles(Role.ADMIN, Role.BANK_MANAGER)
  @ApiOperation({
    summary:
      "Journal d'audit (EF-M5-03) — admin : requête libre ; gestionnaire : limité à une entité de son périmètre",
  })
  async list(
    @CurrentUser() user: AuthUser,
    @Query('entity') entity?: string,
    @Query('entityId') entityId?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ): Promise<{ data: AuditLog[]; meta: { page: number; limit: number; total: number } }> {
    const take = Math.min(Number(limit) || 20, 100);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

    if (user.role === Role.BANK_MANAGER) {
      await this.assertManagerScope(user, entity, entityId);
    }

    const where = { entity: entity || undefined, entityId: entityId || undefined };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { data, meta: { page: Number(page) || 1, limit: take, total } };
  }

  /** Un gestionnaire ne consulte que la chronologie d'une entité de SA banque (EF-M5-03). */
  private async assertManagerScope(
    user: AuthUser,
    entity?: string,
    entityId?: string,
  ): Promise<void> {
    const denied = (): never => {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        "Précisez une entité de votre banque (réservation ou banque) pour consulter l'audit.",
        HttpStatus.FORBIDDEN,
      );
    };
    if (!entity || !entityId || !user.bank) {
      denied();
    }
    if (entity === 'banks') {
      if (entityId !== user.bank!.bankId) denied();
      return;
    }
    if (entity === 'reservations') {
      const reservation = await this.prisma.reservation.findUnique({
        where: { id: entityId },
        select: { bankId: true },
      });
      if (!reservation || reservation.bankId !== user.bank!.bankId) denied();
      return;
    }
    denied();
  }
}
