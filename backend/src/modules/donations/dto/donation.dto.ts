import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BloodGroup, DonationKind, DonationOutcome, DonationType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const PHONE_MESSAGE = 'Le numéro de téléphone doit contenir 8 à 15 chiffres.';

export class CreateDonationDto {
  @ApiPropertyOptional({ description: 'Identification par scan de la carte donneur' })
  @IsOptional()
  @IsString()
  donorProfileId?: string;

  @ApiPropertyOptional({ description: 'Identification par saisie du téléphone (si pas de scan)' })
  @IsOptional()
  @Matches(PHONE_REGEX, { message: PHONE_MESSAGE })
  phone?: string;

  @ApiProperty({ enum: DonationType }) @IsEnum(DonationType) type!: DonationType;
  @ApiProperty({ enum: DonationOutcome }) @IsEnum(DonationOutcome) outcome!: DonationOutcome;

  @ApiPropertyOptional({ enum: DonationKind, default: 'WHOLE_BLOOD' })
  @IsOptional()
  @IsEnum(DonationKind)
  kind?: DonationKind;

  @ApiPropertyOptional({ description: 'Défaut : maintenant' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  donatedAt?: Date;

  @ApiPropertyOptional({ description: 'Obligatoire si outcome = DEFERRED_TEMP' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  returnDate?: Date;

  @ApiPropertyOptional({ enum: BloodGroup, description: 'Groupe confirmé par la banque (EF-M7-01)' })
  @IsOptional()
  @IsEnum(BloodGroup)
  confirmedGroup?: BloodGroup;

  @ApiPropertyOptional({ description: 'Rendez-vous honoré par ce don' })
  @IsOptional()
  @IsString()
  appointmentId?: string;
}

export class CreateLightDonorDto {
  @ApiProperty() @IsString() @Length(2, 60) firstName!: string;
  @ApiProperty() @IsString() @Length(2, 60) lastName!: string;
  @ApiProperty() @Matches(PHONE_REGEX, { message: PHONE_MESSAGE }) phone!: string;
  @ApiProperty() @IsString() @Length(2, 80) commune!: string;
  @ApiPropertyOptional({ enum: BloodGroup }) @IsOptional() @IsEnum(BloodGroup) declaredGroup?: BloodGroup;
  @ApiPropertyOptional({ enum: ['M', 'F'] })
  @IsOptional()
  @Matches(/^[MF]$/)
  sex?: string;
}
