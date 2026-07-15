import { HttpStatus, Injectable } from '@nestjs/common';
import { BloodGroup, Prisma, ProductType } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';

/** Une poche périmant sous 24 h n'est pas réservable (Volet 1 §6.4). */
const MIN_SHELF_HOURS = 24;

export interface AllocatedItem {
  lotId: string;
  quantity: number;
}

interface FreeLotRow {
  id: string;
  free: number;
}

/**
 * Allocation FEFO (First-Expired-First-Out, plan §5.2) : les poches les plus
 * proches de la péremption sont réservées en premier. S'exécute DANS la
 * transaction sérialisable de création ; `FOR UPDATE` verrouille les lots
 * candidats pour sérialiser les allocations concurrentes.
 */
@Injectable()
export class AllocationService {
  async allocateFefo(
    tx: Prisma.TransactionClient,
    params: {
      bankId: string;
      product: ProductType;
      bloodGroup: BloodGroup;
      quantity: number;
    },
  ): Promise<AllocatedItem[]> {
    const minExpiry = new Date(Date.now() + MIN_SHELF_HOURS * 3600_000);
    const lots = await tx.$queryRaw<FreeLotRow[]>(Prisma.sql`
      SELECT l.id, (l.quantity - COALESCE(rv.qty, 0))::int AS free
      FROM "StockLot" l
      LEFT JOIN (
        SELECT ri."lotId", SUM(ri.quantity) AS qty
        FROM "ReservationItem" ri
        JOIN "Reservation" r ON r.id = ri."reservationId"
        WHERE r.status::text IN ('PENDING', 'CONFIRMED')
        GROUP BY ri."lotId"
      ) rv ON rv."lotId" = l.id
      WHERE l."bankId" = ${params.bankId}
        AND l.product::text = ${params.product}
        AND l."bloodGroup"::text = ${params.bloodGroup}
        AND l.status::text = 'AVAILABLE'
        AND l."expiresAt" > ${minExpiry}
        AND (l.quantity - COALESCE(rv.qty, 0)) > 0
      ORDER BY l."expiresAt" ASC
      FOR UPDATE OF l
    `);

    const items: AllocatedItem[] = [];
    let remaining = params.quantity;
    for (const lot of lots) {
      if (remaining <= 0) break;
      const take = Math.min(lot.free, remaining);
      items.push({ lotId: lot.id, quantity: take });
      remaining -= take;
    }

    if (remaining > 0) {
      throw new AppException(
        ErrorCodes.INSUFFICIENT_STOCK,
        'Stock disponible insuffisant pour cette demande. Relancez une recherche : la situation a pu évoluer.',
        HttpStatus.CONFLICT,
        { requested: params.quantity, missing: remaining },
      );
    }
    return items;
  }
}
