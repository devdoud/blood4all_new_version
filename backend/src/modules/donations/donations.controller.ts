import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Donation, DonorProfile, Role } from '@prisma/client';
import { ActiveStatusGuard } from '../../common/auth/active-status.guard';
import { Roles } from '../../common/auth/decorators';
import { BankOwnershipGuard } from '../../common/auth/ownership.guard';
import { CreateDonationDto, CreateLightDonorDto } from './dto/donation.dto';
import { DonationsService } from './donations.service';

@ApiTags('donations')
@ApiBearerAuth()
@UseGuards(ActiveStatusGuard, BankOwnershipGuard)
@Roles(Role.BANK_AGENT, Role.BANK_MANAGER)
@Controller('banks/:bankId')
export class DonationsController {
  constructor(private readonly donationsService: DonationsService) {}

  @Post('donations')
  @ApiOperation({
    summary: 'Enregistrer un don — scan carte ou téléphone, issue prélevé/ajourné (EF-M7-06)',
  })
  create(
    @Param('bankId') bankId: string,
    @Body() dto: CreateDonationDto,
  ): Promise<{ donation: Donation }> {
    return this.donationsService.create(bankId, dto);
  }

  @Post('donors/light')
  @ApiOperation({ summary: 'Créer un profil donneur léger sans smartphone (M15, EF-M15-01)' })
  createLightDonor(@Body() dto: CreateLightDonorDto): Promise<DonorProfile> {
    return this.donationsService.createLightDonor(dto);
  }
}
