import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ActiveStatusGuard } from '../../common/auth/active-status.guard';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, MinTrustLevel, Roles } from '../../common/auth/decorators';
import { TrustLevelGuard } from '../../common/auth/trust-level.guard';
import {
  CreateReservationDto,
  FlagReservationDto,
  ListReservationsQueryDto,
  RefuseReservationDto,
  WithdrawReservationDto,
} from './dto/reservation.dto';
import { ReservationsService, ReservationView } from './reservations.service';

@ApiTags('reservations')
@ApiBearerAuth()
@UseGuards(ActiveStatusGuard)
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Post()
  @Roles(Role.DOCTOR)
  @MinTrustLevel(1)
  @UseGuards(TrustLevelGuard)
  @ApiOperation({ summary: 'Créer une réservation — allocation FEFO, plafonds (EF-M4-01/02/10)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateReservationDto,
  ): Promise<ReservationView> {
    return this.reservationsService.create(user, dto);
  }

  @Get()
  @Roles(Role.DOCTOR, Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({ summary: 'Mes réservations (médecin) ou celles de ma banque' })
  list(@CurrentUser() user: AuthUser, @Query() query: ListReservationsQueryDto) {
    return this.reservationsService.list(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail + chronologie (EF-M5-02) ; QR remis au médecin propriétaire' })
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<ReservationView> {
    return this.reservationsService.detail(user, id);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({
    summary: 'Confirmer (banque) — fixe le TTL de retrait et émet le QR (EF-M4-03/04)',
  })
  confirm(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<ReservationView> {
    return this.reservationsService.confirm(user, id);
  }

  @Post(':id/refuse')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({ summary: 'Refuser (banque) — motif obligatoire, stock libéré' })
  refuse(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: RefuseReservationDto,
  ): Promise<ReservationView> {
    return this.reservationsService.refuse(user, id, dto.reason);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.DOCTOR)
  @ApiOperation({
    summary: 'Annuler (médecin propriétaire) — stock libéré immédiatement (EF-M4-08)',
  })
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<ReservationView> {
    return this.reservationsService.cancel(user, id);
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({
    summary: 'Retrait physique — anti-rejeu atomique, décrément du stock (EF-M4-06/07)',
  })
  withdraw(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: WithdrawReservationDto,
  ): Promise<ReservationView> {
    return this.reservationsService.withdraw(user, id, dto);
  }

  @Post(':id/flag')
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({
    summary: 'Signaler une anomalie — 2 banques distinctes = gel préventif (EF-M1-10)',
  })
  flag(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: FlagReservationDto,
  ): Promise<{ message: string }> {
    return this.reservationsService.flag(user, id, dto);
  }
}
