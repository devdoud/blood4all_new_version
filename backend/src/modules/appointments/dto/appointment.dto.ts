import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsIn, IsOptional, IsString } from 'class-validator';

export const APPOINTMENT_ORIGINS = ['alert', 'campaign', 'spontaneous'] as const;

export class CreateAppointmentDto {
  @ApiProperty() @IsString() bankId!: string;
  @ApiProperty({ description: 'Créneau du rendez-vous (doit être futur)' })
  @Type(() => Date)
  @IsDate()
  slotAt!: Date;
  @ApiPropertyOptional({ enum: APPOINTMENT_ORIGINS, default: 'spontaneous' })
  @IsOptional()
  @IsIn(APPOINTMENT_ORIGINS)
  origin?: (typeof APPOINTMENT_ORIGINS)[number];
  @ApiPropertyOptional({ description: 'Alerte de tension à l’origine du rendez-vous (EF-M9-04)' })
  @IsOptional()
  @IsString()
  tensionAlertId?: string;
}

export class UpdateAppointmentDto {
  @ApiPropertyOptional({ description: 'Nouveau créneau — reprogrammation en un geste (EF-M7-05)' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  slotAt?: Date;
  @ApiPropertyOptional({ description: 'true = annulation' })
  @IsOptional()
  @IsBoolean()
  cancel?: boolean;
}
