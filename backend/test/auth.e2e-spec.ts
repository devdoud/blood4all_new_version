// Tests d'intégration du lot B1 — base PostgreSQL réelle (blood4all_test).
// Prérequis : docker-compose up -d db && npm run db:test:prepare
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://blood4all:blood4all@localhost:5433/blood4all_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-0123456789abcdef';

import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { AppModule } from '../src/app.module';

class CaptureMailService extends MailService {
  lastCode: string | null = null;
  lastEmail: string | null = null;
  sendPasswordResetCode(email: string, code: string): Promise<void> {
    this.lastEmail = email;
    this.lastCode = code;
    return Promise.resolve();
  }
}

describe('Auth & comptes (B1, intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  const mailCapture = new CaptureMailService();

  const doctorPayload = {
    firstName: 'Ayo',
    lastName: 'Kossou',
    email: 'doc1@example.com',
    phone: '22997000001',
    password: 'MotDePasse!229',
    hospital: 'CNHU Cotonou',
    nationalOrderNo: 'NUM/0001/ONMB/2026',
  };
  const donorPayload = {
    firstName: 'Bola',
    lastName: 'Adjovi',
    email: 'donor1@example.com',
    phone: '22997000002',
    password: 'MotDePasse!229',
    commune: 'Cotonou',
    declaredGroup: 'O_POS',
    consentAlerts: true,
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue(mailCapture)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['healthz', 'readyz'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as App;

    // Base de test propre
    await prisma.$executeRawUnsafe(
      'TRUNCATE "User", "RefreshToken", "PasswordResetToken", "DoctorProfile", "VerificationEvidence", "BloodBank", "BankStaff", "DonorProfile" CASCADE',
    );
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Inscriptions', () => {
    it('inscrit un médecin en PENDING_VALIDATION, trust T0, sans champ sensible en sortie', async () => {
      const res = await request(server)
        .post('/api/v1/auth/register/doctor')
        .send(doctorPayload)
        .expect(201);
      expect(res.body.status).toBe('PENDING_VALIDATION');
      expect(res.body.doctorProfile.trustLevel).toBe(0);
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    });

    it("gèle le compte existant et refuse l'inscription sur doublon de numéro d'ordre (annexe A.4)", async () => {
      const res = await request(server)
        .post('/api/v1/auth/register/doctor')
        .send({ ...doctorPayload, email: 'usurpateur@example.com', phone: '22997000099' })
        .expect(409);
      expect(res.body.error.code).toBe('DUPLICATE_ORDER_NO');

      const original = await prisma.user.findUnique({ where: { email: doctorPayload.email } });
      expect(original?.status).toBe('SUSPENDED');

      const evidence = await prisma.verificationEvidence.findFirst({
        where: { kind: 'DUPLICATE_ATTEMPT' },
      });
      expect(evidence).not.toBeNull();
    });

    it('refuse un email déjà utilisé (409 CONFLICT)', async () => {
      await request(server).post('/api/v1/auth/register/donor').send(donorPayload).expect(201);
      const res = await request(server)
        .post('/api/v1/auth/register/donor')
        .send({ ...donorPayload, phone: '22997000088' })
        .expect(409);
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('inscrit une banque + gestionnaire en PENDING_VALIDATION', async () => {
      const res = await request(server)
        .post('/api/v1/auth/register/bank')
        .send({
          name: 'CNTS Cotonou',
          address: 'Boulevard Saint-Michel, Cotonou',
          latitude: 6.3703,
          longitude: 2.3912,
          phone: '22921000001',
          email: 'cnts@example.com',
          password: 'MotDePasse!229',
        })
        .expect(201);
      expect(res.body.status).toBe('PENDING_VALIDATION');
      expect(res.body.bank.isManager).toBe(true);
      expect(res.body.bank.status).toBe('PENDING_VALIDATION');
    });

    it('rejette un mot de passe trop court (< 10 caractères, ENF-SEC-03)', async () => {
      const res = await request(server)
        .post('/api/v1/auth/register/donor')
        .send({ ...donorPayload, email: 'x@example.com', phone: '22997000077', password: 'court' })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Connexion et session', () => {
    let accessToken: string;
    let refreshToken: string;

    it('connecte le donneur et renvoie une paire de jetons + profil sûr', async () => {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .send({ email: donorPayload.email, password: donorPayload.password })
        .expect(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
      expect(res.body.user.donorProfile.commune).toBe('Cotonou');
      expect(JSON.stringify(res.body.user)).not.toContain('passwordHash');
      accessToken = res.body.accessToken;
      refreshToken = res.body.refreshToken;
    });

    it('GET /me renvoie le profil ; sans jeton → 401 en enveloppe', async () => {
      const me = await request(server)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(me.body.role).toBe('DONOR');

      const anon = await request(server).get('/api/v1/me').expect(401);
      expect(anon.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('PATCH /me met à jour la commune et les consentements', async () => {
      const res = await request(server)
        .patch('/api/v1/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ commune: 'Porto-Novo', consentCommunity: true })
        .expect(200);
      expect(res.body.donorProfile.commune).toBe('Porto-Novo');
      expect(res.body.donorProfile.consentCommunity).toBe(true);
    });

    it('fait tourner le refresh token ; l’ancien est immédiatement invalide', async () => {
      const res = await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken })
        .expect(200);
      const newRefresh = res.body.refreshToken;
      expect(newRefresh).not.toBe(refreshToken);

      // Réutilisation de l'ancien jeton = vol probable → toutes les sessions révoquées
      const reuse = await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken })
        .expect(401);
      expect(reuse.body.error.message).toContain('sécurité');

      // Le nouveau jeton, émis avant la détection, est lui aussi révoqué
      await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: newRefresh })
        .expect(401);
    });

    it('verrouille le compte après 5 échecs, même avec le bon mot de passe ensuite', async () => {
      const email = 'locked@example.com';
      await request(server)
        .post('/api/v1/auth/register/donor')
        .send({ ...donorPayload, email, phone: '22997000066' })
        .expect(201);

      for (let i = 0; i < 5; i++) {
        await request(server)
          .post('/api/v1/auth/login')
          .send({ email, password: 'mauvais-mot-de-passe' })
          .expect(401);
      }
      const locked = await request(server)
        .post('/api/v1/auth/login')
        .send({ email, password: donorPayload.password })
        .expect(403);
      expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    });

    it('logout révoque le refresh token présenté', async () => {
      const login = await request(server)
        .post('/api/v1/auth/login')
        .send({ email: donorPayload.email, password: donorPayload.password })
        .expect(200);
      await request(server)
        .post('/api/v1/auth/logout')
        .send({ refreshToken: login.body.refreshToken })
        .expect(200);
      await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: login.body.refreshToken })
        .expect(401);
    });
  });

  describe('Réinitialisation de mot de passe', () => {
    it('répond 200 même pour un email inconnu (pas d’énumération)', async () => {
      await request(server)
        .post('/api/v1/auth/password-reset/request')
        .send({ email: 'inconnu@example.com' })
        .expect(200);
    });

    it('flux complet : demande → code → nouveau mot de passe → anciennes sessions révoquées', async () => {
      const login = await request(server)
        .post('/api/v1/auth/login')
        .send({ email: donorPayload.email, password: donorPayload.password })
        .expect(200);

      await request(server)
        .post('/api/v1/auth/password-reset/request')
        .send({ email: donorPayload.email })
        .expect(200);
      expect(mailCapture.lastCode).toHaveLength(6);

      await request(server)
        .post('/api/v1/auth/password-reset/confirm')
        .send({
          email: donorPayload.email,
          code: mailCapture.lastCode,
          newPassword: 'NouveauMotDePasse!1',
        })
        .expect(200);

      // Ancien mot de passe refusé, nouvelles sessions avec le nouveau
      await request(server)
        .post('/api/v1/auth/login')
        .send({ email: donorPayload.email, password: donorPayload.password })
        .expect(401);
      await request(server)
        .post('/api/v1/auth/login')
        .send({ email: donorPayload.email, password: 'NouveauMotDePasse!1' })
        .expect(200);

      // Les refresh tokens antérieurs au changement sont morts
      await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: login.body.refreshToken })
        .expect(401);
    });

    it('rejette un code invalide sans révéler la cause exacte', async () => {
      const res = await request(server)
        .post('/api/v1/auth/password-reset/confirm')
        .send({ email: donorPayload.email, code: '000000', newPassword: 'EncoreUnAutre!1234' })
        .expect(400);
      expect(res.body.error.message).toBe('Code invalide ou expiré.');
    });
  });
});
