import { Injectable } from '@nestjs/common';
import { StockThreshold } from '@prisma/client';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { ThresholdCheckService } from './jobs/threshold-check.service';
import { PutThresholdsDto } from './dto/stock.dto';

/** Seuils d'alerte par produit × groupe (EF-M2-04) — réservé au gestionnaire. */
@Injectable()
export class ThresholdsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly thresholdCheck: ThresholdCheckService,
  ) {}

  list(bankId: string): Promise<StockThreshold[]> {
    return this.prisma.stockThreshold.findMany({
      where: { bankId },
      orderBy: [{ product: 'asc' }, { bloodGroup: 'asc' }],
    });
  }

  async put(bankId: string, dto: PutThresholdsDto): Promise<StockThreshold[]> {
    await this.prisma.$transaction(
      dto.items.map((item) =>
        this.prisma.stockThreshold.upsert({
          where: {
            bankId_bloodGroup_product: {
              bankId,
              bloodGroup: item.bloodGroup,
              product: item.product,
            },
          },
          create: {
            id: newId(),
            bankId,
            bloodGroup: item.bloodGroup,
            product: item.product,
            minUnits: item.minUnits,
          },
          update: { minUnits: item.minUnits },
        }),
      ),
    );
    await this.thresholdCheck.checkBank(bankId);
    return this.list(bankId);
  }
}
