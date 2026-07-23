import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BloodGroup, ProductType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateTensionAlertDto {
  @ApiProperty() @IsString() bankId!: string;
  @ApiProperty({ enum: ProductType }) @IsEnum(ProductType) product!: ProductType;
  @ApiProperty({ enum: BloodGroup }) @IsEnum(BloodGroup) bloodGroup!: BloodGroup;
  @ApiProperty({ minimum: 1, maximum: 500 }) @IsInt() @Min(1) @Max(500) targetUnits!: number;
  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  radiusKm?: number;
}

export class RespondTensionAlertDto {
  @ApiProperty({ description: 'Créneau de rendez-vous choisi (doit être futur et éligible)' })
  @Type(() => Date)
  @IsDate()
  slotAt!: Date;
}
