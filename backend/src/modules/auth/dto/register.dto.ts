import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BloodGroup } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const PHONE_MESSAGE = 'Le numéro de téléphone doit contenir 8 à 15 chiffres.';
const PASSWORD_MIN = 10; // ENF-SEC-03

export class RegisterDoctorDto {
  @ApiProperty() @IsString() @Length(2, 60) firstName!: string;
  @ApiProperty() @IsString() @Length(2, 60) lastName!: string;
  @ApiProperty() @IsEmail({}, { message: 'Adresse email invalide.' }) email!: string;
  @ApiProperty() @Matches(PHONE_REGEX, { message: PHONE_MESSAGE }) phone!: string;
  @ApiProperty({ minLength: PASSWORD_MIN })
  @MinLength(PASSWORD_MIN, { message: 'Le mot de passe doit contenir au moins 10 caractères.' })
  password!: string;
  @ApiProperty() @IsString() @Length(2, 120) hospital!: string;
  @ApiProperty({ description: "Numéro d'ordre national (ONMB)" })
  @IsString()
  @Length(4, 60)
  nationalOrderNo!: string;
  @ApiPropertyOptional({ description: 'Référence du justificatif téléversé' })
  @IsOptional()
  @IsString()
  credentialFileUrl?: string;
}

export class RegisterBankDto {
  @ApiProperty() @IsString() @Length(2, 120) name!: string;
  @ApiProperty() @IsString() @Length(4, 200) address!: string;
  @ApiProperty() @IsLatitude() latitude!: number;
  @ApiProperty() @IsLongitude() longitude!: number;
  @ApiProperty() @Matches(PHONE_REGEX, { message: PHONE_MESSAGE }) phone!: string;
  @ApiProperty({ description: 'Email du gestionnaire (compte créé avec la banque)' })
  @IsEmail({}, { message: 'Adresse email invalide.' })
  email!: string;
  @ApiProperty({ minLength: PASSWORD_MIN })
  @MinLength(PASSWORD_MIN, { message: 'Le mot de passe doit contenir au moins 10 caractères.' })
  password!: string;
  @ApiPropertyOptional({ description: "Référence de l'agrément téléversé" })
  @IsOptional()
  @IsString()
  licenseFileUrl?: string;
}

export class RegisterDonorDto {
  @ApiProperty() @IsString() @Length(2, 60) firstName!: string;
  @ApiProperty() @IsString() @Length(2, 60) lastName!: string;
  @ApiProperty() @IsEmail({}, { message: 'Adresse email invalide.' }) email!: string;
  @ApiProperty() @Matches(PHONE_REGEX, { message: PHONE_MESSAGE }) phone!: string;
  @ApiProperty({ minLength: PASSWORD_MIN })
  @MinLength(PASSWORD_MIN, { message: 'Le mot de passe doit contenir au moins 10 caractères.' })
  password!: string;
  @ApiProperty() @IsString() @Length(2, 80) commune!: string;
  @ApiPropertyOptional({ enum: BloodGroup, description: 'Groupe sanguin déclaratif' })
  @IsOptional()
  @IsEnum(BloodGroup)
  declaredGroup?: BloodGroup;
  @ApiPropertyOptional({ description: 'Consentement aux alertes ciblées (ENF-ETH-05a)' })
  @IsOptional()
  @IsBoolean()
  consentAlerts?: boolean;
  @ApiPropertyOptional({
    enum: ['M', 'F'],
    description: 'Requis pour un calcul précis du plafond annuel de dons (Volet 2 §8.1)',
  })
  @IsOptional()
  @Matches(/^[MF]$/)
  sex?: string;
}
