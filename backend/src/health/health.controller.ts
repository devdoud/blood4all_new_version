import { Controller, Get, ServiceUnavailableException, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller({ version: VERSION_NEUTRAL })
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('healthz')
  @ApiOperation({ summary: 'Liveness : le processus répond' })
  healthz(): { status: string } {
    return { status: 'ok' };
  }

  @Get('readyz')
  @ApiOperation({ summary: 'Readiness : dépendances joignables (base de données)' })
  async readyz(): Promise<{ status: string; database: string }> {
    const dbUp = await this.prisma.isHealthy();
    if (!dbUp) {
      throw new ServiceUnavailableException('Base de données injoignable');
    }
    return { status: 'ok', database: 'up' };
  }
}
