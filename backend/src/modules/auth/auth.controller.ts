import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/auth/decorators';
import { SafeUser } from '../users/safe-user.mapper';
import { AuthService, TokenPair } from './auth.service';
import {
  ConfirmPasswordResetDto,
  LoginDto,
  LogoutDto,
  RefreshDto,
  RequestPasswordResetDto,
} from './dto/auth.dto';
import { RegisterBankDto, RegisterDoctorDto, RegisterDonorDto } from './dto/register.dto';

const RESET_MESSAGE =
  'Si un compte existe avec cet email, un code de réinitialisation a été envoyé.';

@ApiTags('auth')
@Public()
@Throttle({ default: { limit: 5, ttl: 60_000 } }) // ENF-SEC-08 : 5 req/min sur l'auth
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register/doctor')
  @ApiOperation({ summary: 'Inscription médecin — compte en attente de validation (EF-M1-02)' })
  registerDoctor(@Body() dto: RegisterDoctorDto): Promise<SafeUser> {
    return this.authService.registerDoctor(dto);
  }

  @Post('register/bank')
  @ApiOperation({ summary: 'Inscription banque de sang + compte gestionnaire (EF-M1-02)' })
  registerBank(@Body() dto: RegisterBankDto): Promise<SafeUser> {
    return this.authService.registerBank(dto);
  }

  @Post('register/donor')
  @ApiOperation({ summary: 'Inscription donneur — compte actif immédiatement' })
  registerDonor(@Body() dto: RegisterDonorDto): Promise<SafeUser> {
    return this.authService.registerDonor(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Connexion — verrouillage après 5 échecs (EF-M1-03)' })
  login(@Body() dto: LoginDto): Promise<TokenPair & { user: SafeUser }> {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotation du refresh token — réutilisation = révocation globale (EF-M1-04)',
  })
  refresh(@Body() dto: RefreshDto): Promise<TokenPair> {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Déconnexion — révoque le refresh token présenté' })
  async logout(@Body() dto: LogoutDto): Promise<{ message: string }> {
    await this.authService.logout(dto.refreshToken);
    return { message: 'Déconnecté.' };
  }

  @Post('password-reset/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Demande de réinitialisation — réponse identique que le compte existe ou non',
  })
  async requestReset(@Body() dto: RequestPasswordResetDto): Promise<{ message: string }> {
    await this.authService.requestPasswordReset(dto.email);
    return { message: RESET_MESSAGE };
  }

  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirmation par code — révoque toutes les sessions' })
  async confirmReset(@Body() dto: ConfirmPasswordResetDto): Promise<{ message: string }> {
    await this.authService.confirmPasswordReset(dto);
    return { message: 'Mot de passe mis à jour. Vous pouvez vous connecter.' };
  }
}
