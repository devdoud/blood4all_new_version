import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BloodGroup, ProductType, ReservationStatus, UrgencyLevel } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class CreateReservationDto {
  @ApiProperty() @IsString() bankId!: string;
  @ApiProperty() @IsString() @Length(2, 120) patientName!: string;
  @ApiProperty({ minimum: 0, maximum: 120 }) @IsInt() @Min(0) @Max(120) patientAge!: number;
  @ApiProperty({ enum: ['M', 'F'] }) @IsIn(['M', 'F']) patientSex!: 'M' | 'F';
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 120) service?: string;
  @ApiProperty({ enum: ProductType }) @IsEnum(ProductType) product!: ProductType;
  @ApiProperty({ enum: BloodGroup, description: 'Groupe de poche choisi dans les résultats' })
  @IsEnum(BloodGroup)
  bloodGroup!: BloodGroup;
  @ApiProperty({ minimum: 1, maximum: 50 }) @IsInt() @Min(1) @Max(50) quantity!: number;
  @ApiProperty({ enum: UrgencyLevel }) @IsEnum(UrgencyLevel) urgency!: UrgencyLevel;
}

export class RefuseReservationDto {
  @ApiProperty({ description: 'Motif obligatoire (EF-M4-03)' })
  @IsString()
  @Length(3, 300)
  reason!: string;
}

export class WithdrawReservationDto {
  @ApiPropertyOptional({ description: 'JWS du QR scanné' })
  @IsOptional()
  @IsString()
  jws?: string;

  @ApiPropertyOptional({ description: 'Code de secours à 8 caractères' })
  @IsOptional()
  @IsString()
  @Length(8, 8)
  shortCode?: string;
}

export class FlagReservationDto {
  @ApiProperty({ description: "Motif du signalement d'anomalie (EF-M1-10)" })
  @IsString()
  @Length(3, 300)
  reason!: string;
}

export class ListReservationsQueryDto {
  @ApiPropertyOptional({ enum: ReservationStatus })
  @IsOptional()
  @IsEnum(ReservationStatus)
  status?: ReservationStatus;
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
