import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BloodGroup, LotStatus, MovementType, ProductType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateLotDto {
  @ApiProperty({ enum: ProductType }) @IsEnum(ProductType) product!: ProductType;
  @ApiProperty({ enum: BloodGroup }) @IsEnum(BloodGroup) bloodGroup!: BloodGroup;
  @ApiProperty({ minimum: 1, maximum: 10000 })
  @IsInt()
  @Min(1)
  @Max(10000)
  quantity!: number;
  @ApiProperty({ description: 'Date de prélèvement (≤ maintenant)' })
  @Type(() => Date)
  @IsDate()
  collectedAt!: Date;
  @ApiPropertyOptional({
    description: 'Péremption — défaut : prélèvement + durée de vie du produit (EF-M2-01)',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  expiresAt?: Date;
}

/** Types de mouvement autorisés en modification manuelle (EF-M2-02). */
export const MANUAL_MOVEMENT_TYPES = [
  MovementType.LOCAL_USE,
  MovementType.TRANSFER,
  MovementType.DESTRUCTION,
  MovementType.ADJUSTMENT,
] as const;

export class UpdateLotDto {
  @ApiProperty({ description: 'Motif obligatoire pour toute modification (EF-M2-02)' })
  @IsString()
  @Length(3, 300)
  reason!: string;

  @ApiPropertyOptional({ description: 'Variation de quantité (négatif = sortie de stock)' })
  @IsOptional()
  @IsInt()
  quantityDelta?: number;

  @ApiPropertyOptional({
    enum: MANUAL_MOVEMENT_TYPES,
    description: 'Type de mouvement si quantityDelta est fourni (défaut : ADJUSTMENT)',
  })
  @IsOptional()
  @IsIn(MANUAL_MOVEMENT_TYPES)
  movementType?: MovementType;

  @ApiPropertyOptional({ description: 'Correction de la date de péremption' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  expiresAt?: Date;
}

export class DeleteLotDto {
  @ApiProperty({ description: 'Motif obligatoire (EF-M2-02)' })
  @IsString()
  @Length(3, 300)
  reason!: string;
}

export class ListLotsQueryDto {
  @ApiPropertyOptional({ enum: ProductType })
  @IsOptional()
  @IsEnum(ProductType)
  product?: ProductType;
  @ApiPropertyOptional({ enum: BloodGroup })
  @IsOptional()
  @IsEnum(BloodGroup)
  bloodGroup?: BloodGroup;
  @ApiPropertyOptional({ enum: LotStatus }) @IsOptional() @IsEnum(LotStatus) status?: LotStatus;
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ThresholdItemDto {
  @ApiProperty({ enum: ProductType }) @IsEnum(ProductType) product!: ProductType;
  @ApiProperty({ enum: BloodGroup }) @IsEnum(BloodGroup) bloodGroup!: BloodGroup;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) minUnits!: number;
}

export class PutThresholdsDto {
  @ApiProperty({ type: [ThresholdItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => ThresholdItemDto)
  items!: ThresholdItemDto[];
}
