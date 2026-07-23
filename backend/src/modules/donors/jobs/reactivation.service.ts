import { Injectable, Logger } from '@nestjs/common';
import { DonorState } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SolicitationService } from '../../solicitation/solicitation.service';

/**
 * Job `donor.reactivation` (plan §5.7, EF-M9-07) : relance douce et espacée
 * des donneurs inactifs depuis plus de 18 mois — distincte des alertes de
 * tension, via le même moteur de sollicitation (quota 1/90j, ENF-ETH-04).
 */
@Injectable()
export class ReactivationService {
  private readonly logger = new Logger(ReactivationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly solicitation: SolicitationService,
  ) {}

  async run(now: Date = new Date()): Promise<{ solicited: number }> {
    const inactive = await this.prisma.donorProfile.findMany({
      where: { state: DonorState.INACTIVE },
      select: { id: true },
    });
    if (inactive.length === 0) {
      return { solicited: 0 };
    }

    const result = await this.solicitation.solicit(
      inactive.map((d) => d.id),
      'reactivation',
      {
        title: 'Votre sang nous manque',
        body: 'Cela fait un moment que nous ne vous avons pas vu. Reprenez le don quand vous le souhaitez — chaque geste compte.',
      },
      now,
    );

    if (result.solicited.length > 0) {
      this.logger.log(`Relance de réactivation: ${result.solicited.length} donneur(s)`);
    }
    return { solicited: result.solicited.length };
  }
}
