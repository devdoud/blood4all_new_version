import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role, SearchWatch } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { ActiveStatusGuard } from '../../common/auth/active-status.guard';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, MinTrustLevel, Roles } from '../../common/auth/decorators';
import { TrustLevelGuard } from '../../common/auth/trust-level.guard';
import { CreateSearchWatchDto, NearbyBanksQueryDto, SearchBloodDto } from './dto/search.dto';
import { NearbyBank, SearchResultBank, SearchService } from './search.service';

@ApiTags('search')
@ApiBearerAuth()
@Controller()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Post('search/blood')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.DOCTOR)
  @MinTrustLevel(1) // verrou anti « faux médecin » : T0 ne voit jamais les stocks (annexe A.7)
  @UseGuards(ActiveStatusGuard, TrustLevelGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } }) // ENF-SEC-08
  @ApiOperation({ summary: 'Recherche de sang compatible, triée par distance (EF-M3-01/02/03)' })
  searchBlood(@Body() dto: SearchBloodDto): Promise<SearchResultBank[]> {
    return this.searchService.searchBlood(dto);
  }

  @Post('search/watch')
  @Roles(Role.DOCTOR)
  @MinTrustLevel(1)
  @UseGuards(ActiveStatusGuard, TrustLevelGuard)
  @ApiOperation({ summary: 'Alerte de disponibilité 24 h après recherche vide (EF-M3-05)' })
  createWatch(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSearchWatchDto,
  ): Promise<SearchWatch> {
    return this.searchService.createWatch(user.doctor!.profileId, dto);
  }

  @Get('banks/nearby')
  @ApiOperation({
    summary: 'Banques proches pour la carte — sans aucune quantité de stock (EF-M3-08)',
  })
  nearbyBanks(@Query() query: NearbyBanksQueryDto): Promise<NearbyBank[]> {
    return this.searchService.nearbyBanks(query);
  }
}
