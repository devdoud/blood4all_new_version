import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Appointment, AlertStatus, Role, TensionAlert } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { CreateTensionAlertDto, RespondTensionAlertDto } from './dto/tension-alert.dto';
import { TensionAlertsService } from './tension-alerts.service';

@ApiTags('tension-alerts')
@ApiBearerAuth()
@Controller('tension-alerts')
export class TensionAlertsController {
  constructor(private readonly tensionAlertsService: TensionAlertsService) {}

  @Get('active')
  @Roles(Role.DONOR)
  @ApiOperation({ summary: 'Alertes actives correspondant au groupe et à la zone du donneur (EF-M9-04)' })
  listActive(@CurrentUser() user: AuthUser): Promise<TensionAlert[]> {
    return this.tensionAlertsService.listActiveForDonor(user.donorProfileId!);
  }

  @Get()
  @Roles(Role.ADMIN, Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({ summary: 'Tableau de bord des alertes (admin/banque)' })
  list(@Query('status') status?: AlertStatus): Promise<TensionAlert[]> {
    return this.tensionAlertsService.listForAdmin(status);
  }

  @Post()
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER, Role.ADMIN)
  @ApiOperation({ summary: 'Déclenchement manuel d’une alerte de tension (EF-M9-01)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateTensionAlertDto,
  ): Promise<TensionAlert> {
    return this.tensionAlertsService.createManual(user, dto);
  }

  @Post(':id/respond')
  @Roles(Role.DONOR)
  @ApiOperation({ summary: 'Prise de rendez-vous immédiate depuis une alerte (EF-M9-04)' })
  respond(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: RespondTensionAlertDto,
  ): Promise<Appointment> {
    return this.tensionAlertsService.respond(user, id, dto);
  }
}
