import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length, Matches } from 'class-validator';

/** Champs modifiables par le titulaire (EF-M1-05) — jamais email, rôle ni niveau de confiance. */
export class UpdateMeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\+?[0-9]{8,15}$/, { message: 'Le numéro de téléphone doit contenir 8 à 15 chiffres.' })
  phone?: string;

  @ApiPropertyOptional({ description: 'Médecin : hôpital d’exercice' })
  @IsOptional()
  @IsString()
  @Length(2, 120)
  hospital?: string;

  @ApiPropertyOptional({ description: 'Donneur : commune' })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  commune?: string;

  @ApiPropertyOptional({ description: 'Donneur : consentement aux alertes ciblées' })
  @IsOptional()
  @IsBoolean()
  consentAlerts?: boolean;

  @ApiPropertyOptional({ description: 'Donneur : consentement à la visibilité communautaire' })
  @IsOptional()
  @IsBoolean()
  consentCommunity?: boolean;
}
