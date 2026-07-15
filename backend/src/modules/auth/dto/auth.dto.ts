import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty() @IsEmail({}, { message: 'Adresse email invalide.' }) email!: string;
  @ApiProperty() @IsString() password!: string;
}

export class RefreshDto {
  @ApiProperty() @IsString() refreshToken!: string;
}

export class LogoutDto {
  @ApiProperty() @IsString() refreshToken!: string;
}

export class RequestPasswordResetDto {
  @ApiProperty() @IsEmail({}, { message: 'Adresse email invalide.' }) email!: string;
}

export class ConfirmPasswordResetDto {
  @ApiProperty() @IsEmail({}, { message: 'Adresse email invalide.' }) email!: string;
  @ApiProperty({ description: 'Code à 6 chiffres reçu par email' })
  @IsString()
  @Length(6, 6)
  code!: string;
  @ApiProperty({ minLength: 10 })
  @MinLength(10, { message: 'Le mot de passe doit contenir au moins 10 caractères.' })
  newPassword!: string;
}
