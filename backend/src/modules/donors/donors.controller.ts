import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DonorProfile, Role } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { NearbyBanksQueryDto } from '../search/dto/search.dto';
import { NearbyBank, SearchService } from '../search/search.service';
import { BadgesService } from './badges.service';
import { EligibilityService, EligibilityView } from './eligibility.service';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('donors')
@ApiBearerAuth()
@Controller()
export class DonorsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
    private readonly searchService: SearchService,
    private readonly badgesService: BadgesService,
  ) {}

  @Get('donors/me')
  @Roles(Role.DONOR)
  @ApiOperation({ summary: 'Profil du donneur connecté, éligibilité incluse (EF-M7-01/03)' })
  async getMe(
    @CurrentUser() user: AuthUser,
  ): Promise<DonorProfile & { eligibility: EligibilityView }> {
    const donor = await this.prisma.donorProfile.findUniqueOrThrow({
      where: { id: user.donorProfileId! },
    });
    return { ...donor, eligibility: this.eligibilityService.toView(donor) };
  }

  @Get('donors/me/eligibility')
  @Roles(Role.DONOR)
  @ApiOperation({ summary: '« Vous pouvez donner / prochain don possible le JJ/MM » (EF-M7-03)' })
  getEligibility(@CurrentUser() user: AuthUser): Promise<EligibilityView> {
    return this.eligibilityService.getEligibility(user.donorProfileId!);
  }

  @Get('donors/me/badges')
  @Roles(Role.DONOR)
  @ApiOperation({ summary: 'Jalons de reconnaissance obtenus (EF-M10-01)' })
  getBadges(@CurrentUser() user: AuthUser) {
    return this.badgesService.listForDonor(user.donorProfileId!);
  }

  @Get('donation-sites')
  @ApiOperation({
    summary: 'Carte des lieux de don proches — banques actives, sans quantité de stock (EF-M7-04)',
  })
  donationSites(@Query() query: NearbyBanksQueryDto): Promise<NearbyBank[]> {
    return this.searchService.nearbyBanks(query);
  }
}
