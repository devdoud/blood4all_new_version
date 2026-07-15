// Tests d'intégration du lot B2 — base PostgreSQL réelle (blood4all_test).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://blood4all:blood4all@localhost:5433/blood4all_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-0123456789abcdef';

import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountStatus, LotStatus, MovementType, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { newId } from '../src/common/ids';
import { LotExpiryService } from '../src/modules/stock/jobs/lot-expiry.service';
import { ThresholdCheckService } from '../src/modules/stock/jobs/threshold-check.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { AppModule } from '../src/app.module';

const DAY = 24 * 3600_000;
const PASSWORD = 'MotDePasse!229';

describe('Stock (B2, intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;

  let bankAId: string;
  let bankBId: string;
  let managerAToken: string;
  let agentAToken: string;
  let managerBToken: string; // banque B : PENDING_VALIDATION
  let donorToken: string;

  async function login(email: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['healthz', 'readyz'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as App;

    await prisma.$executeRawUnsafe(
      'TRUNCATE "User", "RefreshToken", "PasswordResetToken", "DoctorProfile", "VerificationEvidence", "BloodBank", "BankStaff", "DonorProfile", "StockLot", "StockMovement", "StockThreshold" CASCADE',
    );

    // Banque A (activée) — via l'API puis activation directe (endpoints admin au lot B6)
    const bankA = await request(server)
      .post('/api/v1/auth/register/bank')
      .send({
        name: 'CNTS Cotonou',
        address: 'Boulevard Saint-Michel, Cotonou',
        latitude: 6.3703,
        longitude: 2.3912,
        phone: '22921000001',
        email: 'manager-a@example.com',
        password: PASSWORD,
      })
      .expect(201);
    bankAId = bankA.body.bank.id;
    await prisma.user.update({
      where: { email: 'manager-a@example.com' },
      data: { status: AccountStatus.ACTIVE },
    });
    await prisma.bloodBank.update({
      where: { id: bankAId },
      data: { status: AccountStatus.ACTIVE },
    });
    managerAToken = await login('manager-a@example.com');

    // Agent de la banque A (créé en direct — la gestion des agents arrive au lot B6)
    const agentUserId = newId();
    await prisma.user.create({
      data: {
        id: agentUserId,
        role: Role.BANK_AGENT,
        email: 'agent-a@example.com',
        phone: '22921000002',
        passwordHash: await argon2.hash(PASSWORD),
        status: AccountStatus.ACTIVE,
      },
    });
    await prisma.bankStaff.create({
      data: { id: newId(), userId: agentUserId, bankId: bankAId, isManager: false },
    });
    agentAToken = await login('agent-a@example.com');

    // Banque B : reste PENDING_VALIDATION
    const bankB = await request(server)
      .post('/api/v1/auth/register/bank')
      .send({
        name: 'Banque Porto-Novo',
        address: 'Porto-Novo',
        latitude: 6.4969,
        longitude: 2.6289,
        phone: '22921000003',
        email: 'manager-b@example.com',
        password: PASSWORD,
      })
      .expect(201);
    bankBId = bankB.body.bank.id;
    managerBToken = await login('manager-b@example.com');

    // Donneur (pour le test de rôle)
    await request(server)
      .post('/api/v1/auth/register/donor')
      .send({
        firstName: 'Bola',
        lastName: 'Adjovi',
        email: 'donor-stock@example.com',
        phone: '22997000010',
        password: PASSWORD,
        commune: 'Cotonou',
      })
      .expect(201);
    donorToken = await login('donor-stock@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Création de lots (EF-M2-01)', () => {
    it('crée un lot CGR avec péremption auto-calculée (+42 j) et mouvement ENTRY', async () => {
      const collectedAt = new Date(Date.now() - 1 * DAY);
      const res = await request(server)
        .post(`/api/v1/banks/${bankAId}/stock`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .send({ product: 'CGR', bloodGroup: 'O_POS', quantity: 10, collectedAt })
        .expect(201);

      const expires = new Date(res.body.expiresAt as string);
      const diffDays = Math.round((expires.getTime() - collectedAt.getTime()) / DAY);
      expect(diffDays).toBe(42);

      const movements = await prisma.stockMovement.findMany({ where: { lotId: res.body.id } });
      expect(movements).toHaveLength(1);
      expect(movements[0].type).toBe(MovementType.ENTRY);
      expect(movements[0].delta).toBe(10);
    });

    it('refuse une date de prélèvement future (400)', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankAId}/stock`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .send({
          product: 'CGR',
          bloodGroup: 'A_POS',
          quantity: 5,
          collectedAt: new Date(Date.now() + DAY),
        })
        .expect(400);
    });

    it('bloque une banque non validée (403, ActiveStatusGuard)', async () => {
      const res = await request(server)
        .post(`/api/v1/banks/${bankBId}/stock`)
        .set('Authorization', `Bearer ${managerBToken}`)
        .send({
          product: 'CGR',
          bloodGroup: 'O_POS',
          quantity: 5,
          collectedAt: new Date(Date.now() - DAY),
        })
        .expect(403);
      expect(res.body.error.message).toContain('attente de validation');
    });

    it("bloque l'accès au stock d'une autre banque (403, BankOwnershipGuard)", async () => {
      await request(server)
        .post(`/api/v1/banks/${bankBId}/stock`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .send({
          product: 'CGR',
          bloodGroup: 'O_POS',
          quantity: 5,
          collectedAt: new Date(Date.now() - DAY),
        })
        .expect(403);
    });

    it('bloque un donneur (403, RolesGuard)', async () => {
      await request(server)
        .get(`/api/v1/banks/${bankAId}/stock`)
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(403);
    });
  });

  describe('Modification et sorties (EF-M2-02)', () => {
    let lotId: string;

    beforeAll(async () => {
      const res = await request(server)
        .post(`/api/v1/banks/${bankAId}/stock`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({
          product: 'PFC',
          bloodGroup: 'B_NEG',
          quantity: 8,
          collectedAt: new Date(Date.now() - 2 * DAY),
        })
        .expect(201);
      lotId = res.body.id;
    });

    it('refuse une modification sans motif (400)', async () => {
      await request(server)
        .patch(`/api/v1/banks/${bankAId}/stock/${lotId}`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({ quantityDelta: -2 })
        .expect(400);
    });

    it('enregistre une sortie LOCAL_USE avec motif et décrémente', async () => {
      const res = await request(server)
        .patch(`/api/v1/banks/${bankAId}/stock/${lotId}`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({ quantityDelta: -2, movementType: 'LOCAL_USE', reason: 'Usage bloc opératoire' })
        .expect(200);
      expect(res.body.quantity).toBe(6);

      const movement = await prisma.stockMovement.findFirst({
        where: { lotId, type: MovementType.LOCAL_USE },
      });
      expect(movement?.delta).toBe(-2);
      expect(movement?.reason).toBe('Usage bloc opératoire');
    });

    it('refuse une sortie supérieure au restant (409)', async () => {
      const res = await request(server)
        .patch(`/api/v1/banks/${bankAId}/stock/${lotId}`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({ quantityDelta: -100, movementType: 'LOCAL_USE', reason: 'Erreur volontaire' })
        .expect(409);
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('passe le lot à DEPLETED quand la quantité tombe à 0', async () => {
      const res = await request(server)
        .patch(`/api/v1/banks/${bankAId}/stock/${lotId}`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({ quantityDelta: -6, movementType: 'TRANSFER', reason: 'Transfert CHU' })
        .expect(200);
      expect(res.body.status).toBe(LotStatus.DEPLETED);
    });

    it('DELETE retire le lot (WITHDRAWN + DESTRUCTION) puis refuse toute modification', async () => {
      const created = await request(server)
        .post(`/api/v1/banks/${bankAId}/stock`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({
          product: 'CP',
          bloodGroup: 'AB_POS',
          quantity: 3,
          collectedAt: new Date(Date.now() - DAY),
        })
        .expect(201);

      const deleted = await request(server)
        .delete(`/api/v1/banks/${bankAId}/stock/${created.body.id}`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({ reason: 'Poches endommagées' })
        .expect(200);
      expect(deleted.body.status).toBe(LotStatus.WITHDRAWN);

      const destruction = await prisma.stockMovement.findFirst({
        where: { lotId: created.body.id, type: MovementType.DESTRUCTION },
      });
      expect(destruction?.delta).toBe(-3);

      await request(server)
        .patch(`/api/v1/banks/${bankAId}/stock/${created.body.id}`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({ quantityDelta: 1, reason: 'Tentative interdite' })
        .expect(409);
    });

    it("l'historique des mouvements est paginé et complet (EF-M2-08)", async () => {
      const res = await request(server)
        .get(`/api/v1/banks/${bankAId}/stock-movements?page=1&limit=5`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(200);
      expect(res.body.meta.total).toBeGreaterThanOrEqual(5);
      expect(res.body.data.length).toBeLessThanOrEqual(5);
      expect(res.body.data[0].lot).toBeDefined();
    });
  });

  describe('Seuils et tableau de bord (EF-M2-03/04)', () => {
    it('refuse la configuration des seuils à un agent (gestionnaire uniquement)', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankAId}/thresholds`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({ items: [{ product: 'CGR', bloodGroup: 'O_NEG', minUnits: 5 }] })
        .expect(403);
    });

    it('configure les seuils (upsert) en tant que gestionnaire', async () => {
      const res = await request(server)
        .post(`/api/v1/banks/${bankAId}/thresholds`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .send({
          items: [
            { product: 'CGR', bloodGroup: 'O_NEG', minUnits: 5 },
            { product: 'CGR', bloodGroup: 'O_POS', minUnits: 2 },
          ],
        })
        .expect(201);
      expect(res.body).toHaveLength(2);
    });

    it('le tableau de bord agrège dispo, péremptions proches et sous-seuils', async () => {
      // Lot périmant dans ~3 jours (collecté il y a 39 j, CGR = 42 j)
      await request(server)
        .post(`/api/v1/banks/${bankAId}/stock`)
        .set('Authorization', `Bearer ${agentAToken}`)
        .send({
          product: 'CGR',
          bloodGroup: 'A_NEG',
          quantity: 4,
          collectedAt: new Date(Date.now() - 39 * DAY),
        })
        .expect(201);

      const res = await request(server)
        .get(`/api/v1/banks/${bankAId}/dashboard`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(200);

      const oPos = res.body.availability.find(
        (cell: { product: string; bloodGroup: string }) =>
          cell.product === 'CGR' && cell.bloodGroup === 'O_POS',
      );
      expect(oPos.physical).toBe(10);
      expect(oPos.available).toBe(10);

      expect(
        res.body.expiringSoon.some((item: { bloodGroup: string }) => item.bloodGroup === 'A_NEG'),
      ).toBe(true);

      // O_NEG : seuil 5, stock 0 → sous seuil ; O_POS : seuil 2, stock 10 → OK
      const low = res.body.lowStock;
      expect(
        low.some((item: { bloodGroup: string; available: number }) => item.bloodGroup === 'O_NEG'),
      ).toBe(true);
      expect(low.some((item: { bloodGroup: string }) => item.bloodGroup === 'O_POS')).toBe(false);
    });
  });

  describe('Jobs (plan §5.7) — idempotents, horloge simulée', () => {
    it('lot.expire : passe les lots périmés à EXPIRED avec mouvement EXPIRY, sans doublon au 2e passage', async () => {
      const lotExpiry = app.get(LotExpiryService);
      const future = new Date(Date.now() + 10 * DAY); // le lot A_NEG (à ~3 j) sera périmé

      const first = await lotExpiry.run(future);
      expect(first.expiredLots).toBeGreaterThanOrEqual(1);

      const expired = await prisma.stockLot.findFirst({
        where: { bankId: bankAId, bloodGroup: 'A_NEG', status: LotStatus.EXPIRED },
      });
      expect(expired).not.toBeNull();
      const expiryMovements = await prisma.stockMovement.count({
        where: { lotId: expired!.id, type: MovementType.EXPIRY },
      });
      expect(expiryMovements).toBe(1);

      // Idempotence : rien de nouveau au second passage
      const second = await lotExpiry.run(future);
      expect(second.expiredLots).toBe(0);
      const stillOne = await prisma.stockMovement.count({
        where: { lotId: expired!.id, type: MovementType.EXPIRY },
      });
      expect(stillOne).toBe(1);
    });

    it('threshold-check : détecte les sous-seuils, résultat stable sur double exécution', async () => {
      const thresholdCheck = app.get(ThresholdCheckService);
      const first = await thresholdCheck.checkBank(bankAId);
      const second = await thresholdCheck.checkBank(bankAId);
      expect(first).toEqual(second);
      expect(first.some((breach) => breach.bloodGroup === 'O_NEG' && breach.available === 0)).toBe(
        true,
      );
    });

    it('la dispo du tableau de bord exclut les lots périmés', async () => {
      const res = await request(server)
        .get(`/api/v1/banks/${bankAId}/dashboard`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(200);
      expect(
        res.body.availability.some((cell: { bloodGroup: string }) => cell.bloodGroup === 'A_NEG'),
      ).toBe(false);
    });
  });
});
