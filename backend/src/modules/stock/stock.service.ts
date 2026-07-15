import { HttpStatus, Injectable } from '@nestjs/common';
import { LotStatus, MovementType, Prisma, StockLot } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { ThresholdCheckService } from './jobs/threshold-check.service';
import { CreateLotDto, DeleteLotDto, ListLotsQueryDto, UpdateLotDto } from './dto/stock.dto';

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number };
}

@Injectable()
export class StockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly thresholdCheck: ThresholdCheckService,
  ) {}

  async createLot(bankId: string, actorId: string, dto: CreateLotDto): Promise<StockLot> {
    const now = new Date();
    if (dto.collectedAt > now) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'La date de prélèvement ne peut pas être dans le futur.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const config = await this.prisma.productConfig.findUniqueOrThrow({
      where: { product: dto.product },
    });
    const expiresAt =
      dto.expiresAt ?? new Date(dto.collectedAt.getTime() + config.shelfLifeDays * 24 * 3600_000);
    if (expiresAt <= now) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'La date de péremption est déjà dépassée : ce lot ne peut pas être enregistré comme disponible.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const lot = await this.prisma.$transaction(async (tx) => {
      const created = await tx.stockLot.create({
        data: {
          id: newId(),
          bankId,
          product: dto.product,
          bloodGroup: dto.bloodGroup,
          quantity: dto.quantity,
          collectedAt: dto.collectedAt,
          expiresAt,
        },
      });
      await tx.stockMovement.create({
        data: {
          id: newId(),
          lotId: created.id,
          type: MovementType.ENTRY,
          delta: dto.quantity,
          actorId,
        },
      });
      return created;
    });

    await this.thresholdCheck.checkBank(bankId);
    return lot;
  }

  async updateLot(
    bankId: string,
    lotId: string,
    actorId: string,
    dto: UpdateLotDto,
  ): Promise<StockLot> {
    const lot = await this.findOwnedLot(bankId, lotId);

    const updated = await this.prisma.$transaction(async (tx) => {
      let quantity = lot.quantity;
      if (dto.quantityDelta !== undefined && dto.quantityDelta !== 0) {
        quantity = lot.quantity + dto.quantityDelta;
        if (quantity < 0) {
          throw new AppException(
            ErrorCodes.CONFLICT,
            `Sortie impossible : le lot ne contient que ${lot.quantity} poche(s).`,
            HttpStatus.CONFLICT,
          );
        }
        await tx.stockMovement.create({
          data: {
            id: newId(),
            lotId: lot.id,
            type: dto.movementType ?? MovementType.ADJUSTMENT,
            delta: dto.quantityDelta,
            reason: dto.reason,
            actorId,
          },
        });
      }

      return tx.stockLot.update({
        where: { id: lot.id },
        data: {
          quantity,
          status: quantity === 0 ? LotStatus.DEPLETED : lot.status,
          expiresAt: dto.expiresAt ?? lot.expiresAt,
        },
      });
    });

    await this.thresholdCheck.checkBank(bankId);
    return updated;
  }

  /** Retrait complet du lot (destruction / sortie définitive), motif obligatoire. */
  async deleteLot(
    bankId: string,
    lotId: string,
    actorId: string,
    dto: DeleteLotDto,
  ): Promise<StockLot> {
    const lot = await this.findOwnedLot(bankId, lotId);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (lot.quantity > 0) {
        await tx.stockMovement.create({
          data: {
            id: newId(),
            lotId: lot.id,
            type: MovementType.DESTRUCTION,
            delta: -lot.quantity,
            reason: dto.reason,
            actorId,
          },
        });
      }
      return tx.stockLot.update({
        where: { id: lot.id },
        data: { quantity: 0, status: LotStatus.WITHDRAWN },
      });
    });

    await this.thresholdCheck.checkBank(bankId);
    return updated;
  }

  async listLots(bankId: string, query: ListLotsQueryDto): Promise<Paginated<StockLot>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.StockLotWhereInput = {
      bankId,
      product: query.product,
      bloodGroup: query.bloodGroup,
      status: query.status,
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockLot.findMany({
        where,
        orderBy: { expiresAt: 'asc' }, // FEFO : les plus proches de la péremption d'abord
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.stockLot.count({ where }),
    ]);
    return { data, meta: { page, limit, total } };
  }

  async listMovements(
    bankId: string,
    page: number,
    limit: number,
  ): Promise<Paginated<Prisma.StockMovementGetPayload<{ include: { lot: true } }>>> {
    const where: Prisma.StockMovementWhereInput = { lot: { bankId } };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        include: { lot: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return { data, meta: { page, limit, total } };
  }

  private async findOwnedLot(bankId: string, lotId: string): Promise<StockLot> {
    const lot = await this.prisma.stockLot.findFirst({ where: { id: lotId, bankId } });
    if (!lot) {
      throw new AppException(ErrorCodes.NOT_FOUND, 'Lot introuvable.', HttpStatus.NOT_FOUND);
    }
    if (lot.status === LotStatus.WITHDRAWN) {
      throw new AppException(
        ErrorCodes.CONFLICT,
        'Ce lot a été retiré du stock et ne peut plus être modifié.',
        HttpStatus.CONFLICT,
      );
    }
    return lot;
  }
}
