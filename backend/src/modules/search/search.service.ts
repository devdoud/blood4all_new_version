import { Injectable } from '@nestjs/common';
import { Prisma, SearchWatch } from '@prisma/client';
import { BloodGroupCode, compatibleGroupsDetailed } from '../../domain/compatibility/compatibility';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateSearchWatchDto,
  NearbyBanksQueryDto,
  SEARCH_DEFAULTS,
  SearchBloodDto,
} from './dto/search.dto';

/** Une poche périmant sous 24 h n'est plus réservable (Volet 1 §6.4) : la recherche l'exclut. */
const MIN_SHELF_HOURS = 24;
const WATCH_TTL_HOURS = 24; // EF-M3-05

export interface SearchResultBank {
  bankId: string;
  name: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  availability: {
    group: BloodGroupCode;
    isoGroup: boolean;
    secondary: boolean;
    units: number;
  }[];
}

export interface NearbyBank {
  bankId: string;
  name: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  openingHours: unknown;
}

interface SearchRow {
  id: string;
  name: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  distance_m: number;
  blood_group: string;
  units: number;
}

interface NearbyRow {
  id: string;
  name: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  distance_m: number;
  opening_hours: unknown;
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Recherche de produits sanguins (plan §5.3) : groupes compatibles selon la
   * matrice du produit, banques ACTIVE dans le rayon, stock disponible agrégé
   * en SQL (PostGIS), tri par distance. Le décompte des poches réservées
   * (PENDING/CONFIRMED) sera soustrait au lot B4.
   */
  async searchBlood(dto: SearchBloodDto): Promise<SearchResultBank[]> {
    const detailed = compatibleGroupsDetailed(dto.patientGroup, dto.product);
    const groupCodes = detailed.map((entry) => entry.group as string);
    const radiusM = (dto.radiusKm ?? SEARCH_DEFAULTS.radiusKm) * 1000;

    // Les unités affichées sont le stock DISPONIBLE : physique − réservé (PENDING/CONFIRMED, lot B4).
    const rows = await this.prisma.$queryRaw<SearchRow[]>(Prisma.sql`
      WITH reserved AS (
        SELECT ri."lotId", SUM(ri.quantity) AS qty
        FROM "ReservationItem" ri
        JOIN "Reservation" r ON r.id = ri."reservationId"
        WHERE r.status::text IN ('PENDING', 'CONFIRMED')
        GROUP BY ri."lotId"
      )
      SELECT b.id, b.name, b.address, b.phone, b.latitude, b.longitude,
             ST_Distance(b.geog, ST_SetSRID(ST_MakePoint(${dto.lng}, ${dto.lat}), 4326)::geography) AS distance_m,
             l."bloodGroup"::text AS blood_group,
             SUM(l.quantity - COALESCE(rv.qty, 0))::int AS units
      FROM "BloodBank" b
      JOIN "StockLot" l ON l."bankId" = b.id
      LEFT JOIN reserved rv ON rv."lotId" = l.id
      WHERE b.status::text = 'ACTIVE'
        AND ST_DWithin(b.geog, ST_SetSRID(ST_MakePoint(${dto.lng}, ${dto.lat}), 4326)::geography, ${radiusM})
        AND l.status::text = 'AVAILABLE'
        AND l."expiresAt" > now() + interval '${Prisma.raw(String(MIN_SHELF_HOURS))} hours'
        AND l.product::text = ${dto.product}
        AND l."bloodGroup"::text = ANY(${groupCodes})
      GROUP BY b.id, b.name, b.address, b.phone, b.latitude, b.longitude, b.geog, l."bloodGroup"
      HAVING SUM(l.quantity - COALESCE(rv.qty, 0)) > 0
      ORDER BY distance_m ASC
    `);

    const flagsByGroup = new Map(detailed.map((entry) => [entry.group as string, entry]));
    const banks = new Map<string, SearchResultBank>();
    for (const row of rows) {
      let bank = banks.get(row.id);
      if (!bank) {
        bank = {
          bankId: row.id,
          name: row.name,
          address: row.address,
          phone: row.phone,
          latitude: row.latitude,
          longitude: row.longitude,
          distanceKm: Math.round((row.distance_m / 1000) * 10) / 10,
          availability: [],
        };
        banks.set(row.id, bank);
      }
      const flags = flagsByGroup.get(row.blood_group);
      bank.availability.push({
        group: row.blood_group as BloodGroupCode,
        isoGroup: flags?.iso ?? false,
        secondary: flags?.secondary ?? false,
        units: row.units,
      });
    }

    // Iso-groupe en tête de chaque liste de disponibilité (EF-M3-02)
    const ordered = groupCodes;
    for (const bank of banks.values()) {
      bank.availability.sort((a, b) => ordered.indexOf(a.group) - ordered.indexOf(b.group));
    }
    return [...banks.values()];
  }

  /** Banques proches pour la carte — AUCUNE quantité de stock (EF-M3-08). */
  async nearbyBanks(query: NearbyBanksQueryDto): Promise<NearbyBank[]> {
    const radiusM = (query.radiusKm ?? SEARCH_DEFAULTS.radiusKm) * 1000;
    const rows = await this.prisma.$queryRaw<NearbyRow[]>(Prisma.sql`
      SELECT b.id, b.name, b.address, b.phone, b.latitude, b.longitude,
             b."openingHours" AS opening_hours,
             ST_Distance(b.geog, ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography) AS distance_m
      FROM "BloodBank" b
      WHERE b.status::text = 'ACTIVE'
        AND ST_DWithin(b.geog, ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography, ${radiusM})
      ORDER BY distance_m ASC
    `);
    return rows.map((row) => ({
      bankId: row.id,
      name: row.name,
      address: row.address,
      phone: row.phone,
      latitude: row.latitude,
      longitude: row.longitude,
      distanceKm: Math.round((row.distance_m / 1000) * 10) / 10,
      openingHours: row.opening_hours,
    }));
  }

  /** Veille de disponibilité 24 h (EF-M3-05) — notification branchée au lot B5. */
  createWatch(doctorProfileId: string, dto: CreateSearchWatchDto): Promise<SearchWatch> {
    return this.prisma.searchWatch.create({
      data: {
        id: newId(),
        doctorProfileId,
        product: dto.product,
        bloodGroup: dto.patientGroup,
        quantity: dto.quantity,
        latitude: dto.lat,
        longitude: dto.lng,
        radiusKm: dto.radiusKm ?? SEARCH_DEFAULTS.radiusKm,
        expiresAt: new Date(Date.now() + WATCH_TTL_HOURS * 3600_000),
      },
    });
  }
}
