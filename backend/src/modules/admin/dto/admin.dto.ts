import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductType, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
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

/**
 * Checklist de vérification documentaire (annexe A.4 du Volet 1).
 * Chaque coche devient une VerificationEvidence signée par l'admin (`verifiedBy`).
 */
export const EVIDENCE_KINDS = [
  'DOCUMENTS_CONSISTENT', // A.4-1 : concordance carte pro / pièce d'identité / formulaire
  'ONMB_TABLE_MATCH', // A.4-2 : praticien trouvé dans le tableau de l'ordre
  'HOSPITAL_CALLBACK', // A.4-3 : contre-appel du standard officiel de l'hôpital
  'HOSPITAL_LIST', // A.5  : confirmation institutionnelle (liste signée) → T2
  'OTHER',
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

/** Coches exigées avant l'activation d'un compte médecin (T0 → T1). */
export const REQUIRED_EVIDENCE_FOR_APPROVAL: EvidenceKind[] = [
  'DOCUMENTS_CONSISTENT',
  'ONMB_TABLE_MATCH',
  'HOSPITAL_CALLBACK',
];

export class ListPendingQueryDto {
  @ApiPropertyOptional({ enum: [Role.DOCTOR, Role.BANK_MANAGER] })
  @IsOptional()
  @IsIn([Role.DOCTOR, Role.BANK_MANAGER])
  role?: Role;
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

export class RejectAccountDto {
  @ApiProperty({ description: 'Motif obligatoire, notifié au demandeur (EF-M8-01)' })
  @IsString()
  @Length(5, 500)
  reason!: string;
}

export class AddEvidenceDto {
  @ApiProperty({ enum: EVIDENCE_KINDS })
  @IsIn(EVIDENCE_KINDS)
  kind!: EvidenceKind;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 500) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fileUrl?: string;
}

export class SetTrustDto {
  @ApiProperty({ description: 'Niveau de confiance cible (annexe A.3)', enum: [0, 1, 2] })
  @IsIn([0, 1, 2])
  level!: number;
  @ApiProperty({ description: 'Motif obligatoire — toute décision est journalisée' })
  @IsString()
  @Length(5, 500)
  reason!: string;
  @ApiPropertyOptional({ description: 'Lever ou poser la suspension de réservation' })
  @IsOptional()
  @IsBoolean()
  reservationSuspended?: boolean;
}

export class ResolveFlagDto {
  @ApiPropertyOptional({ description: 'Conclusion de l’instruction' })
  @IsOptional()
  @IsString()
  @Length(1, 500)
  note?: string;
}

export class ProductConfigItemDto {
  @ApiProperty({ enum: ProductType }) @IsEnum(ProductType) product!: ProductType;
  @ApiProperty({ minimum: 1, maximum: 730 }) @IsInt() @Min(1) @Max(730) shelfLifeDays!: number;
  @ApiProperty() @IsString() @Length(2, 120) label!: string;
}

export class PutProductConfigDto {
  @ApiProperty({ type: [ProductConfigItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => ProductConfigItemDto)
  items!: ProductConfigItemDto[];
}
