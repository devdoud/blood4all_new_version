import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Bootstrap (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    // Configuration minimale : le healthz ne requiert pas de base réelle.
    process.env.DATABASE_URL ??= 'postgresql://blood4all:blood4all@localhost:5433/blood4all';
    process.env.NODE_ENV = 'test';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['healthz', 'readyz'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /healthz → 200 (liveness, hors préfixe /api)', () => {
    return request(app.getHttpServer() as App)
      .get('/healthz')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it("GET /api/v1/route-inconnue → 404 au format d'enveloppe d'erreur", async () => {
    const res = await request(app.getHttpServer() as App)
      .get('/api/v1/route-inconnue')
      .expect(404);
    expect(res.body).toHaveProperty('error.code', 'NOT_FOUND');
    expect(res.body).toHaveProperty('error.message');
    expect(res.body).toHaveProperty('error.details');
  });
});
