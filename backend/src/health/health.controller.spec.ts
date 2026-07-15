import { ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  function build(dbUp: boolean): HealthController {
    const prisma = { isHealthy: jest.fn().mockResolvedValue(dbUp) } as unknown as PrismaService;
    return new HealthController(prisma);
  }

  it('healthz répond ok sans dépendre de la base', () => {
    expect(build(false).healthz()).toEqual({ status: 'ok' });
  });

  it('readyz répond ok quand la base est joignable', async () => {
    await expect(build(true).readyz()).resolves.toEqual({ status: 'ok', database: 'up' });
  });

  it('readyz renvoie 503 quand la base est injoignable', async () => {
    await expect(build(false).readyz()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
