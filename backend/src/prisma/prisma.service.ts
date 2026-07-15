import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Connexion paresseuse : Prisma se connecte au premier appel.
 * `/healthz` (liveness) reste donc vert même si la base est indisponible ;
 * seul `/readyz` reflète l'état de la base.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Ping de la base pour la readiness. */
  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      this.logger.warn(
        `Base de données injoignable: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}
