import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';

/** Vérification par QR (jws) ou par code court de secours (EF-M4-05). Au moins l'un des deux. */
export class VerifyQrDto {
  @ApiPropertyOptional({ description: 'Contenu du QR scanné (JWS)' })
  @IsOptional()
  @IsString()
  jws?: string;

  @ApiPropertyOptional({ description: 'Code de secours à 8 caractères' })
  @IsOptional()
  @IsString()
  @Length(8, 8)
  shortCode?: string;
}
