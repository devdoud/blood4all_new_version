import { Injectable } from '@nestjs/common';
import { BloodGroup, LotStatus, Prisma, ProductType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface AvailabilityCell {
  product: ProductType;
  bloodGroup: BloodGroup;
  physical: number;
  reserved: number;
  available: number;
}

export interface BankDashboard {
  availability: AvailabilityCell[];
  expiringSoon: {
    lotId: string;
    product: ProductType;
    bloodGroup: BloodGroup;
    quantity: number;
    expiresAt: Date;
  }[];
  lowStock: {
    product: ProductType;
    bloodGroup: BloodGroup;
    available: number;
    minUnits: number;
  }[];
}

const EXPIRING_SOON_DAYS = 7; // EF-M2-03

interface ReservedRow {
  product: ProductType;
  blood_group: BloodGroup;
  reserved: number;
}

/**
 * Stock disponible (plan §5.2) : Σ quantité des lots AVAILABLE non périmés,
 * moins les poches réservées (réservations PENDING/CONFIRMED — lot B4).
 * Le calcul reste en requêtes agrégées, jamais une itération en mémoire.
 */
@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async availabilityByBank(bankId: string, now: Date = new Date()): Promise<AvailabilityCell[]> {
    const [grouped, reservedRows] = await Promise.all([
      this.prisma.stockLot.groupBy({
        by: ['product', 'bloodGroup'],
        where: { bankId, status: LotStatus.AVAILABLE, expiresAt: { gt: now } },
        _sum: { quantity: true },
      }),
      this.prisma.$queryRaw<ReservedRow[]>(Prisma.sql`
        SELECT l.product, l."bloodGroup" AS blood_group, SUM(ri.quantity)::int AS reserved
        FROM "ReservationItem" ri
        JOIN "Reservation" r ON r.id = ri."reservationId"
        JOIN "StockLot" l ON l.id = ri."lotId"
        WHERE l."bankId" = ${bankId} AND r.status::text IN ('PENDING', 'CONFIRMED')
        GROUP BY l.product, l."bloodGroup"
      `),
    ]);
    const reservedByKey = new Map(
      reservedRows.map((row) => [`${row.product}:${row.blood_group}`, row.reserved]),
    );
    return grouped.map((row) => {
      const physical = row._sum.quantity ?? 0;
      const reserved = reservedByKey.get(`${row.product}:${row.bloodGroup}`) ?? 0;
      return {
        product: row.product,
        bloodGroup: row.bloodGroup,
        physical,
        reserved,
        available: physical - reserved,
      };
    });
  }

  async dashboard(bankId: string, now: Date = new Date()): Promise<BankDashboard> {
    const [availability, expiring, thresholds] = await Promise.all([
      this.availabilityByBank(bankId, now),
      this.prisma.stockLot.findMany({
        where: {
          bankId,
          status: LotStatus.AVAILABLE,
          expiresAt: {
            gt: now,
            lte: new Date(now.getTime() + EXPIRING_SOON_DAYS * 24 * 3600_000),
          },
        },
        orderBy: { expiresAt: 'asc' },
      }),
      this.prisma.stockThreshold.findMany({ where: { bankId } }),
    ]);

    const availableByKey = new Map(
      availability.map((cell) => [`${cell.product}:${cell.bloodGroup}`, cell.available]),
    );
    const lowStock = thresholds
      .map((threshold) => ({
        product: threshold.product,
        bloodGroup: threshold.bloodGroup,
        available: availableByKey.get(`${threshold.product}:${threshold.bloodGroup}`) ?? 0,
        minUnits: threshold.minUnits,
      }))
      .filter((item) => item.available < item.minUnits);

    return {
      availability,
      expiringSoon: expiring.map((lot) => ({
        lotId: lot.id,
        product: lot.product,
        bloodGroup: lot.bloodGroup,
        quantity: lot.quantity,
        expiresAt: lot.expiresAt,
      })),
      lowStock,
    };
  }
}
