import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AdminService } from './admin.service';
import {
  AddEvidenceDto,
  ListPendingQueryDto,
  PutProductConfigDto,
  RejectAccountDto,
  ResolveFlagDto,
  SetTrustDto,
} from './dto/admin.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // ---------- Comptes ----------

  @Get('accounts/pending')
  @ApiOperation({ summary: 'File de validation des comptes professionnels (EF-M8-01, SLA 48 h)' })
  listPending(@Query() query: ListPendingQueryDto) {
    return this.adminService.listPending(query);
  }

  @Post('accounts/:userId/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Activer un compte — médecin : checklist A.4 complète exigée (T0→T1)' })
  approve(@CurrentUser() admin: AuthUser, @Param('userId') userId: string) {
    return this.adminService.approveAccount(admin, userId);
  }

  @Post('accounts/:userId/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refuser un compte — motif obligatoire, notifié' })
  reject(
    @CurrentUser() admin: AuthUser,
    @Param('userId') userId: string,
    @Body() dto: RejectAccountDto,
  ) {
    return this.adminService.rejectAccount(admin, userId, dto.reason);
  }

  // ---------- Vérification médecin ----------

  @Get('doctors/:profileId/verification')
  @ApiOperation({ summary: 'Dossier de vérification : pièces, coches, signalements (annexe A.4)' })
  getVerification(@Param('profileId') profileId: string) {
    return this.adminService.getDoctorVerification(profileId);
  }

  @Post('doctors/:profileId/evidences')
  @ApiOperation({ summary: 'Coche de checklist — signée par l’admin vérificateur' })
  addEvidence(
    @CurrentUser() admin: AuthUser,
    @Param('profileId') profileId: string,
    @Body() dto: AddEvidenceDto,
  ) {
    return this.adminService.addEvidence(admin, profileId, dto);
  }

  @Post('doctors/:profileId/trust')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Changer le niveau de confiance / lever une suspension — motivé' })
  setTrust(
    @CurrentUser() admin: AuthUser,
    @Param('profileId') profileId: string,
    @Body() dto: SetTrustDto,
  ) {
    return this.adminService.setTrust(admin, profileId, dto);
  }

  // ---------- Signalements ----------

  @Get('flags')
  @ApiOperation({ summary: 'Signalements des banques (EF-M1-10) — non instruits par défaut' })
  listFlags(
    @Query('resolved') resolved = 'false',
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.adminService.listFlags(
      resolved === 'true',
      Math.max(Number(page) || 1, 1),
      Math.min(Number(limit) || 20, 100),
    );
  }

  @Post('flags/:flagId/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clore l’instruction d’un signalement' })
  resolveFlag(
    @CurrentUser() admin: AuthUser,
    @Param('flagId') flagId: string,
    @Body() dto: ResolveFlagDto,
  ) {
    return this.adminService.resolveFlag(admin, flagId, dto);
  }

  // ---------- Stats & référentiels ----------

  @Get('stats')
  @ApiOperation({ summary: 'Supervision : comptes, réservations 30 j, stock national (EF-M8-02)' })
  stats() {
    return this.adminService.stats();
  }

  @Get('referentials')
  @ApiOperation({ summary: 'Référentiel des produits sanguins (EF-M8-04)' })
  getReferentials() {
    return this.adminService.getReferentials();
  }

  @Put('referentials/products')
  @ApiOperation({ summary: 'Mettre à jour les durées de vie des produits (EF-M8-04)' })
  putProducts(@Body() dto: PutProductConfigDto) {
    return this.adminService.putProductConfig(dto);
  }
}
