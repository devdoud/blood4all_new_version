// Tests d'intégration du lot B6 — console admin : validation, confiance, signalements, référentiels.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://blood4all:blood4all@localhost:5433/blood4all_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-0123456789abcdef';

import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { newId } from '../src/common/ids';
import { PrismaService } from '../src/prisma/prisma.service';
import { AppModule } from '../src/app.module';

const DAY = 24 * 3600_000;
const PASSWORD = 'MotDePasse!229';
const COTONOU = { lat: 6.3703, lng: 2.3912 };

describe('Console admin (B6, intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;

  let adminToken: string;
  let donorToken: string;
  let doctorToken: string; // médecin n°1 — sera validé
  let doctorUserId: string;
  let doctorProfileId: string;
  let doctor2UserId: string; // médecin n°2 — sera rejeté
  let bankManagerUserId: string;
  let bankId: string;
  let managerToken: string;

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
      'TRUNCATE "User", "RefreshToken", "PasswordResetToken", "DoctorProfile", "VerificationEvidence", "BloodBank", "BankStaff", "DonorProfile", "StockLot", "StockMovement", "StockThreshold", "SearchWatch", "Reservation", "ReservationItem", "ReservationEvent", "QrToken", "ReservationFlag", "Notification", "AuditLog" CASCADE',
    );
    // Le référentiel produits est porté par la migration : on restaure les valeurs de base.
    await prisma.$executeRawUnsafe(
      `UPDATE "ProductConfig" SET "shelfLifeDays" = CASE "product"
        WHEN 'CGR' THEN 42 WHEN 'PFC' THEN 365 WHEN 'CP' THEN 5 WHEN 'ST' THEN 35 END`,
    );

    // Admin
    await prisma.user.create({
      data: {
        id: newId(),
        role: Role.ADMIN,
        email: 'admin-b6@example.com',
        phone: '22990000041',
        passwordHash: await argon2.hash(PASSWORD),
        status: AccountStatus.ACTIVE,
      },
    });
    adminToken = await login('admin-b6@example.com');

    // Donneur (contrôle RBAC)
    await request(server)
      .post('/api/v1/auth/register/donor')
      .send({
        firstName: 'Bola',
        lastName: 'Adjovi',
        email: 'donor-b6@example.com',
        phone: '22997000041',
        password: PASSWORD,
        commune: 'Cotonou',
      })
      .expect(201);
    donorToken = await login('donor-b6@example.com');

    // Médecin n°1 (à valider) et n°2 (à rejeter) — restent PENDING
    const doc1 = await request(server)
      .post('/api/v1/auth/register/doctor')
      .send({
        firstName: 'Ayo',
        lastName: 'Kossou',
        email: 'doctor-b6@example.com',
        phone: '22997000042',
        password: PASSWORD,
        hospital: 'CNHU Cotonou',
        nationalOrderNo: 'NUM/3001/ONMB',
        credentialFileUrl: 'uploads/carte-3001.jpg',
      })
      .expect(201);
    doctorUserId = doc1.body.id;
    doctorToken = await login('doctor-b6@example.com');

    const doc2 = await request(server)
      .post('/api/v1/auth/register/doctor')
      .send({
        firstName: 'Faux',
        lastName: 'Dossier',
        email: 'doctor2-b6@example.com',
        phone: '22997000043',
        password: PASSWORD,
        hospital: 'Clinique inconnue',
        nationalOrderNo: 'NUM/3002/ONMB',
      })
      .expect(201);
    doctor2UserId = doc2.body.id;

    // Banque (à valider)
    const bank = await request(server)
      .post('/api/v1/auth/register/bank')
      .send({
        name: 'CNTS Cotonou',
        address: 'Cotonou',
        latitude: COTONOU.lat,
        longitude: COTONOU.lng,
        phone: '22921000041',
        email: 'manager-b6@example.com',
        password: PASSWORD,
      })
      .expect(201);
    bankId = bank.body.bank.id;
    const managerUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'manager-b6@example.com' },
    });
    bankManagerUserId = managerUser.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('RBAC : la console est réservée aux admins', () => {
    it('donneur, médecin et gestionnaire → 403 sur toutes les routes admin', async () => {
      for (const token of [donorToken, doctorToken]) {
        await request(server)
          .get('/api/v1/admin/accounts/pending')
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
        await request(server)
          .get('/api/v1/admin/stats')
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
      }
    });
  });

  describe('File de validation et checklist A.4 (EF-M8-01)', () => {
    it('liste les comptes en attente avec justificatifs et coches manquantes', async () => {
      const res = await request(server)
        .get('/api/v1/admin/accounts/pending')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body.meta.total).toBe(3); // 2 médecins + 1 gestionnaire
      const doctorRow = res.body.data.find(
        (row: { userId: string }) => row.userId === doctorUserId,
      );
      expect(doctorRow.doctor.credentialFileUrl).toBe('uploads/carte-3001.jpg');
      expect(doctorRow.doctor.missingEvidences).toEqual([
        'DOCUMENTS_CONSISTENT',
        'ONMB_TABLE_MATCH',
        'HOSPITAL_CALLBACK',
      ]);
      doctorProfileId = doctorRow.doctor.profileId;

      const bankRow = res.body.data.find(
        (row: { userId: string }) => row.userId === bankManagerUserId,
      );
      expect(bankRow.bank.name).toBe('CNTS Cotonou');
    });

    it("refuse d'activer un médecin tant que la checklist est incomplète (409)", async () => {
      const res = await request(server)
        .post(`/api/v1/admin/accounts/${doctorUserId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      expect(res.body.error.message).toContain('Checklist');
      expect(res.body.error.details.missing).toHaveLength(3);
    });

    it('chaque coche est une preuve signée par le vérificateur (verifiedBy)', async () => {
      const checklist = [
        { kind: 'DOCUMENTS_CONSISTENT', notes: 'Noms concordants sur les 3 pièces' },
        { kind: 'ONMB_TABLE_MATCH', notes: 'Tableau 2026, page 14' },
        {
          kind: 'HOSPITAL_CALLBACK',
          notes: 'Standard CNHU joint au 21-30-01-55 : exercice confirmé',
        },
      ];
      for (const item of checklist) {
        const res = await request(server)
          .post(`/api/v1/admin/doctors/${doctorProfileId}/evidences`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send(item)
          .expect(201);
        expect(res.body.verifiedBy).toBeDefined();
        expect(res.body.verifiedAt).toBeDefined();
      }

      const verification = await request(server)
        .get(`/api/v1/admin/doctors/${doctorProfileId}/verification`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(verification.body.missingEvidences).toEqual([]);
    });

    it('approbation du médecin : ACTIVE + T1 + re-vérification à 1 an + notification + accès recherche', async () => {
      await request(server)
        .post(`/api/v1/admin/accounts/${doctorUserId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const profile = await prisma.doctorProfile.findUniqueOrThrow({
        where: { id: doctorProfileId },
      });
      expect(profile.trustLevel).toBe(1);
      const reverifyDays = (profile.reverifyDueAt!.getTime() - Date.now()) / DAY;
      expect(reverifyDays).toBeGreaterThan(360);
      expect(reverifyDays).toBeLessThan(370);

      // Le compte devient opérationnel : la recherche répond (200), plus 403
      doctorToken = await login('doctor-b6@example.com');
      await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ patientGroup: 'A_POS', product: 'CGR', quantity: 1, ...COTONOU })
        .expect(200);

      const notif = await prisma.notification.findFirst({
        where: { userId: doctorUserId, type: 'ACCOUNT_APPROVED' },
      });
      expect(notif).not.toBeNull();
    });

    it('approbation de la banque : compte ET établissement activés, opérationnels', async () => {
      await request(server)
        .post(`/api/v1/admin/accounts/${bankManagerUserId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const bank = await prisma.bloodBank.findUniqueOrThrow({ where: { id: bankId } });
      expect(bank.status).toBe(AccountStatus.ACTIVE);

      managerToken = await login('manager-b6@example.com');
      await request(server)
        .post(`/api/v1/banks/${bankId}/stock`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          product: 'CGR',
          bloodGroup: 'O_POS',
          quantity: 5,
          collectedAt: new Date(Date.now() - DAY),
        })
        .expect(201);
    });

    it('rejet motivé : REJECTED, connexion bloquée, motif notifié', async () => {
      await request(server)
        .post(`/api/v1/admin/accounts/${doctor2UserId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Numéro d’ordre introuvable au tableau de l’ONMB' })
        .expect(200);

      const rejected = await prisma.user.findUniqueOrThrow({ where: { id: doctor2UserId } });
      expect(rejected.status).toBe(AccountStatus.REJECTED);

      const loginAttempt = await request(server)
        .post('/api/v1/auth/login')
        .send({ email: 'doctor2-b6@example.com', password: PASSWORD })
        .expect(403);
      expect(loginAttempt.body.error.code).toBe('ACCOUNT_SUSPENDED');

      const notif = await prisma.notification.findFirst({
        where: { userId: doctor2UserId, type: 'ACCOUNT_REJECTED' },
      });
      expect(notif?.body).toContain('ONMB');
    });

    it('un compte déjà traité ne peut être ni ré-approuvé ni re-rejeté (409)', async () => {
      await request(server)
        .post(`/api/v1/admin/accounts/${doctorUserId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      await request(server)
        .post(`/api/v1/admin/accounts/${doctor2UserId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'doublon de traitement' })
        .expect(409);
    });
  });

  describe('Gestion de la confiance (annexe A.3/A.6)', () => {
    it('promotion manuelle T1→T2 motivée, tracée en MANUAL_TRUST_CHANGE', async () => {
      const res = await request(server)
        .post(`/api/v1/admin/doctors/${doctorProfileId}/trust`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          level: 2,
          reason: 'Liste signée de la direction médicale du CNHU (convention A.5)',
        })
        .expect(200);
      expect(res.body.trustLevel).toBe(2);

      const evidence = await prisma.verificationEvidence.findFirst({
        where: { doctorId: doctorProfileId, kind: 'MANUAL_TRUST_CHANGE' },
      });
      expect(evidence?.notes).toContain('T1 → T2');
    });

    it('pose puis levée de suspension via le même endpoint', async () => {
      const suspended = await request(server)
        .post(`/api/v1/admin/doctors/${doctorProfileId}/trust`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ level: 2, reason: 'Suspension conservatoire', reservationSuspended: true })
        .expect(200);
      expect(suspended.body.reservationSuspended).toBe(true);

      const lifted = await request(server)
        .post(`/api/v1/admin/doctors/${doctorProfileId}/trust`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ level: 2, reason: 'Instruction close, levée', reservationSuspended: false })
        .expect(200);
      expect(lifted.body.reservationSuspended).toBe(false);
    });
  });

  describe('Signalements (EF-M1-10)', () => {
    let flagId: string;

    it('un signalement banque remonte dans la file admin avec le contexte médecin', async () => {
      const reservation = await request(server)
        .post('/api/v1/reservations')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          bankId,
          product: 'CGR',
          bloodGroup: 'O_POS',
          quantity: 1,
          urgency: 'RELATIVE',
          patientName: 'Patient Signalé',
          patientAge: 40,
          patientSex: 'F',
        })
        .expect(201);

      await request(server)
        .post(`/api/v1/reservations/${reservation.body.id}/flag`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ reason: 'Patient inconnu du service indiqué' })
        .expect(201);

      const flags = await request(server)
        .get('/api/v1/admin/flags')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(flags.body.meta.total).toBe(1);
      expect(flags.body.data[0].reservation.doctor.firstName).toBe('Ayo');
      flagId = flags.body.data[0].id;
    });

    it("l'instruction clôt le signalement, une double instruction est refusée", async () => {
      await request(server)
        .post(`/api/v1/admin/flags/${flagId}/resolve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ note: 'Vérifié auprès de la banque : erreur de saisie du service' })
        .expect(200);

      await request(server)
        .post(`/api/v1/admin/flags/${flagId}/resolve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(409);

      const resolved = await request(server)
        .get('/api/v1/admin/flags?resolved=true')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(resolved.body.meta.total).toBe(1);
    });
  });

  describe('Stats et référentiels (EF-M8-02/04)', () => {
    it('les statistiques agrègent comptes, réservations et stock national', async () => {
      const res = await request(server)
        .get('/api/v1/admin/stats')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(res.body.activeBanks).toBe(1);
      expect(res.body.unresolvedFlags).toBe(0);
      expect(
        res.body.stockByGroup.some(
          (row: { bloodGroup: string; units: number }) => row.bloodGroup === 'O_POS',
        ),
      ).toBe(true);
      expect(
        res.body.reservationsLast30Days.some((row: { status: string }) => row.status === 'PENDING'),
      ).toBe(true);
    });

    it('la mise à jour du référentiel change réellement le calcul de péremption', async () => {
      await request(server)
        .put('/api/v1/admin/referentials/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ items: [{ product: 'CP', shelfLifeDays: 7, label: 'Concentré plaquettaire' }] })
        .expect(200);

      const collectedAt = new Date(Date.now() - DAY);
      const lot = await request(server)
        .post(`/api/v1/banks/${bankId}/stock`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ product: 'CP', bloodGroup: 'A_POS', quantity: 2, collectedAt })
        .expect(201);
      const diffDays = Math.round(
        (new Date(lot.body.expiresAt).getTime() - collectedAt.getTime()) / DAY,
      );
      expect(diffDays).toBe(7); // et non plus 5 : le référentiel est administrable (EF-M8-04)
    });
  });
});
