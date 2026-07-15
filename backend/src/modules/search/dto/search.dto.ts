import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BloodGroup, ProductType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsLatitude, IsLongitude, IsOptional, Max, Min } from 'class-validator';

export enum UrgencyLevel {
  IMMEDIATE_VITAL = 'IMMEDIATE_VITAL',
  VITAL = 'VITAL',
  RELATIVE = 'RELATIVE',
}

const DEFAULT_RADIUS_KM = 25; // EF-M3-07
const MAX_RADIUS_KM = 1000; // tout le territoire

export class SearchBloodDto {
  @ApiProperty({ enum: BloodGroup, description: 'Groupe sanguin DU PATIENT' })
  @IsEnum(BloodGroup)
  patientGroup!: BloodGroup;

  @ApiProperty({ enum: ProductType })
  @IsEnum(ProductType)
  product!: ProductType;

  @ApiProperty({ minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;

  @ApiProperty() @IsLatitude() lat!: number;
  @ApiProperty() @IsLongitude() lng!: number;

  @ApiPropertyOptional({ default: DEFAULT_RADIUS_KM, maximum: MAX_RADIUS_KM })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RADIUS_KM)
  radiusKm?: number;

  @ApiPropertyOptional({ enum: UrgencyLevel, description: 'Transmis à la réservation (lot B4)' })
  @IsOptional()
  @IsEnum(UrgencyLevel)
  urgency?: UrgencyLevel;
}

export class NearbyBanksQueryDto {
  @ApiProperty() @Type(() => Number) @IsLatitude() lat!: number;
  @ApiProperty() @Type(() => Number) @IsLongitude() lng!: number;
  @ApiPropertyOptional({ default: DEFAULT_RADIUS_KM, maximum: MAX_RADIUS_KM })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RADIUS_KM)
  radiusKm?: number;
}

export class CreateSearchWatchDto {
  @ApiProperty({ enum: BloodGroup }) @IsEnum(BloodGroup) patientGroup!: BloodGroup;
  @ApiProperty({ enum: ProductType }) @IsEnum(ProductType) product!: ProductType;
  @ApiProperty({ minimum: 1, maximum: 50 }) @IsInt() @Min(1) @Max(50) quantity!: number;
  @ApiProperty() @IsLatitude() lat!: number;
  @ApiProperty() @IsLongitude() lng!: number;
  @ApiPropertyOptional({ default: DEFAULT_RADIUS_KM, maximum: MAX_RADIUS_KM })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RADIUS_KM)
  radiusKm?: number;
}

export const SEARCH_DEFAULTS = { radiusKm: DEFAULT_RADIUS_KM };
