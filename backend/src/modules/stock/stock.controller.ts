import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role, StockLot, StockThreshold } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { ActiveStatusGuard } from '../../common/auth/active-status.guard';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { BankOwnershipGuard } from '../../common/auth/ownership.guard';
import { AvailabilityService, BankDashboard } from './availability.service';
import {
  CreateLotDto,
  DeleteLotDto,
  ListLotsQueryDto,
  PutThresholdsDto,
  UpdateLotDto,
} from './dto/stock.dto';
import { StockService } from './stock.service';
import { ThresholdsService } from './thresholds.service';

@ApiTags('stock')
@ApiBearerAuth()
@UseGuards(ActiveStatusGuard, BankOwnershipGuard)
@Controller('banks/:bankId')
export class StockController {
  constructor(
    private readonly stockService: StockService,
    private readonly availabilityService: AvailabilityService,
    private readonly thresholdsService: ThresholdsService,
  ) {}

  @Get('dashboard')
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER, Role.ADMIN)
  @ApiOperation({ summary: 'Tableau de bord : stock, péremptions < 7 j, sous-seuils (EF-M2-03)' })
  dashboard(@Param('bankId') bankId: string): Promise<BankDashboard> {
    return this.availabilityService.dashboard(bankId);
  }

  @Get('stock')
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER, Role.ADMIN)
  @ApiOperation({ summary: 'Lots du stock, triés FEFO (péremption la plus proche d’abord)' })
  listLots(@Param('bankId') bankId: string, @Query() query: ListLotsQueryDto) {
    return this.stockService.listLots(bankId, query);
  }

  @Post('stock')
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({ summary: 'Enregistrer un lot — péremption auto-calculée (EF-M2-01)' })
  createLot(
    @Param('bankId') bankId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateLotDto,
  ): Promise<StockLot> {
    return this.stockService.createLot(bankId, user.id, dto);
  }

  @Patch('stock/:lotId')
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({ summary: 'Modifier un lot / sortie de stock — motif obligatoire (EF-M2-02)' })
  updateLot(
    @Param('bankId') bankId: string,
    @Param('lotId') lotId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateLotDto,
  ): Promise<StockLot> {
    return this.stockService.updateLot(bankId, lotId, user.id, dto);
  }

  @Delete('stock/:lotId')
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
  @ApiOperation({ summary: 'Retirer un lot du stock (destruction) — motif obligatoire' })
  deleteLot(
    @Param('bankId') bankId: string,
    @Param('lotId') lotId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: DeleteLotDto,
  ): Promise<StockLot> {
    return this.stockService.deleteLot(bankId, lotId, user.id, dto);
  }

  @Get('stock-movements')
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER, Role.ADMIN)
  @ApiOperation({ summary: 'Historique des mouvements de stock (EF-M2-08)' })
  listMovements(
    @Param('bankId') bankId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.stockService.listMovements(bankId, Number(page), Math.min(Number(limit), 100));
  }

  @Get('thresholds')
  @Roles(Role.BANK_AGENT, Role.BANK_MANAGER, Role.ADMIN)
  @ApiOperation({ summary: "Seuils d'alerte configurés" })
  getThresholds(@Param('bankId') bankId: string): Promise<StockThreshold[]> {
    return this.thresholdsService.list(bankId);
  }

  @Post('thresholds')
  @Roles(Role.BANK_MANAGER)
  @ApiOperation({ summary: "Configurer les seuils d'alerte — gestionnaire uniquement (EF-M2-04)" })
  putThresholds(
    @Param('bankId') bankId: string,
    @Body() dto: PutThresholdsDto,
  ): Promise<StockThreshold[]> {
    return this.thresholdsService.put(bankId, dto);
  }
}
