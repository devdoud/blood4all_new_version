import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ActiveStatusGuard } from '../../common/auth/active-status.guard';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { VerifyQrDto } from './dto/verify-qr.dto';
import { QrService, QrVerification } from './qr.service';

@ApiTags('qr')
@ApiBearerAuth()
@Controller('qr')
export class QrController {
  constructor(private readonly qrService: QrService) {}

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
  @UseGuards(ActiveStatusGuard)
  @ApiOperation({
    summary: 'Vérification serveur d’un QR de retrait — verdict explicite (EF-M4-06)',
  })
  verify(@CurrentUser() user: AuthUser, @Body() dto: VerifyQrDto): Promise<QrVerification> {
    if (!dto.jws && !dto.shortCode) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'Fournissez le QR scanné ou le code de secours.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.qrService.verify(user, dto);
  }
}
