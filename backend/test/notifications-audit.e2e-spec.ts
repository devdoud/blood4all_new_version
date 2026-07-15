// Tests d'intégration du lot B5 — audit append-only + notifications multi-canal.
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
import { ReservationExpiryService } from '../src/modules/reservations/jobs/reservation-expiry.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { AppModule } from '../src/app.module';

const DAY = 24 * 3600_000;
const PASSWORD = 'MotDePasse!229';
const COTONOU = { latitude: 6.3703, longitude: 2.3912 };

/** L'audit HTTP est asynchrone (fire-and-forget) : petite attente avant assertion. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

describe('Audit & notifications (B5, intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;

  let bankAId: string;
  let managerAToken: string;
  let managerAUserId: string;
  let managerBToken: string;
  let doctorToken: string;
  let adminToken: string;

  async function login(email: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return res.body.accessToken as string;
  }

  async function createReservation(quantity = 1): Promise<string> {
    const res = await request(server)
      .post('/api/v1/reservations')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        bankId: bankAId,
        product: 'CGR',
        bloodGroup: 'O_POS',
        quantity,
        urgency: 'VITAL',
        patientName: 'Patient Test',
        patientAge: 30,
        patientSex: 'M',
      })
      .expect(201);
    return res.body.id as string;
  }

  async function notificationsOf(token: string): Promise<{ type: string; body: string }[]> {
    const res = await request(server)
      .get('/api/v1/notifications?limit=50')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return res.body.data as { type: string; body: string }[];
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

    // Banque A active + stock
    const bankA = await request(server)
      .post('/api/v1/auth/register/bank')
      .send({
        name: 'CNTS Cotonou',
        address: 'Cotonou',
        ...{ latitude: COTONOU.latitude, longitude: COTONOU.longitude },
        phone: '22921000031',
        email: 'notif-manager-a@example.com',
        password: PASSWORD,
      })
      .expect(201);
    bankAId = bankA.body.bank.id;
    const managerA = await prisma.user.update({
      where: { email: 'notif-manager-a@example.com' },
      data: { status: AccountStatus.ACTIVE },
    });
    managerAUserId = managerA.id;
    await prisma.bloodBank.update({
      where: { id: bankAId },
      data: { status: AccountStatus.ACTIVE },
    });
    managerAToken = await login('notif-manager-a@example.com');

    await request(server)
      .post(`/api/v1/banks/${bankAId}/stock`)
      .set('Authorization', `Bearer ${managerAToken}`)
      .send({
        product: 'CGR',
        bloodGroup: 'O_POS',
        quantity: 10,
        collectedAt: new Date(Date.now() - DAY),
      })
      .expect(201);

    // Banque B active (pour ACCESS_DENIED inter-banques)
    const bankB = await request(server)
      .post('/api/v1/auth/register/bank')
      .send({
        name: 'CDTS Porto-Novo',
        address: 'Porto-Novo',
        latitude: 6.4969,
        longitude: 2.6289,
        phone: '22921000032',
        email: 'notif-manager-b@example.com',
        password: PASSWORD,
      })
      .expect(201);
    await prisma.user.update({
      where: { email: 'notif-manager-b@example.com' },
      data: { status: AccountStatus.ACTIVE },
    });
    await prisma.bloodBank.update({
      where: { id: bankB.body.bank.id },
      data: { status: AccountStatus.ACTIVE },
    });
    managerBToken = await login('notif-manager-b@example.com');

    // Médecin T1 actif
    await request(server)
      .post('/api/v1/auth/register/doctor')
      .send({
        firstName: 'Ayo',
        lastName: 'Kossou',
        email: 'notif-doctor@example.com',
        phone: '22997000031',
        password: PASSWORD,
        hospital: 'CNHU',
        nationalOrderNo: 'NUM/2001/ONMB',
      })
      .expect(201);
    await prisma.user.update({
      where: { email: 'notif-doctor@example.com' },
      data: { status: AccountStatus.ACTIVE },
    });
    await prisma.doctorProfile.updateMany({
      where: { nationalOrderNo: 'NUM/2001/ONMB' },
      data: { trustLevel: 1 },
    });
    doctorToken = await login('notif-doctor@example.com');

    // Admin (endpoints admin au lot B6 — créé en direct)
    await prisma.user.create({
      data: {
        id: newId(),
        role: Role.ADMIN,
        email: 'notif-admin@example.com',
        phone: '22990000031',
        passwordHash: await argon2.hash(PASSWORD),
        status: AccountStatus.ACTIVE,
      },
    });
    adminToken = await login('notif-admin@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Notifications sur le cycle de réservation (EF-M6-01)', () => {
    it('création → la banque est notifiée ; confirmation → le médecin est notifié (critique)', async () => {
      const reservationId = await createReservation(2);
      const bankNotifs = await notificationsOf(managerAToken);
      expect(bankNotifs.some((n) => n.type === 'RESERVATION_REQUESTED')).toBe(true);

      await request(server)
        .post(`/api/v1/reservations/${reservationId}/confirm`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(200);
      const doctorNotifs = await notificationsOf(doctorToken);
      const confirmed = doctorNotifs.find((n) => n.type === 'RESERVATION_CONFIRMED');
      expect(confirmed).toBeDefined();
      expect(confirmed!.body).toContain('CNTS Cotonou');
    });

    it('refus → le médecin reçoit le motif ; annulation → la banque est notifiée', async () => {
      const refusedId = await createReservation(1);
      await request(server)
        .post(`/api/v1/reservations/${refusedId}/refuse`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .send({ reason: 'Stock réquisitionné pour urgence interne' })
        .expect(200);
      const doctorNotifs = await notificationsOf(doctorToken);
      const refused = doctorNotifs.find((n) => n.type === 'RESERVATION_REFUSED');
      expect(refused?.body).toContain('Stock réquisitionné');

      const cancelledId = await createReservation(1);
      await request(server)
        .post(`/api/v1/reservations/${cancelledId}/cancel`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
      const bankNotifs = await notificationsOf(managerAToken);
      expect(bankNotifs.some((n) => n.type === 'RESERVATION_CANCELLED')).toBe(true);
    });

    it('expiration (job) → médecin ET banque notifiés + audit acteur système', async () => {
      const id = await createReservation(1);
      await request(server)
        .post(`/api/v1/reservations/${id}/confirm`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(200);

      const expiry = app.get(ReservationExpiryService);
      const result = await expiry.run(new Date(Date.now() + 30 * 3600_000));
      expect(result.expired).toBeGreaterThanOrEqual(1);

      const doctorNotifs = await notificationsOf(doctorToken);
      expect(doctorNotifs.some((n) => n.type === 'RESERVATION_EXPIRED')).toBe(true);
      const bankNotifs = await notificationsOf(managerAToken);
      expect(bankNotifs.some((n) => n.type === 'RESERVATION_EXPIRED')).toBe(true);

      const auditEntry = await prisma.auditLog.findFirst({
        where: { action: 'RESERVATION_EXPIRED', entityId: id },
      });
      expect(auditEntry).not.toBeNull();
      expect(auditEntry!.actorId).toBeNull(); // système
    });

    it('seuil sous stock : gestionnaire notifié UNE fois malgré plusieurs mutations (dédup 24 h)', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankAId}/thresholds`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .send({ items: [{ product: 'CGR', bloodGroup: 'AB_NEG', minUnits: 4 }] })
        .expect(201);

      // Deux mutations de stock déclenchent chacune le check → une seule notification
      for (let i = 0; i < 2; i++) {
        await request(server)
          .post(`/api/v1/banks/${bankAId}/stock`)
          .set('Authorization', `Bearer ${managerAToken}`)
          .send({
            product: 'PFC',
            bloodGroup: 'A_POS',
            quantity: 1,
            collectedAt: new Date(Date.now() - DAY),
          })
          .expect(201);
      }
      const notifs = await notificationsOf(managerAToken);
      const thresholdNotifs = notifs.filter(
        (n) => n.type === 'STOCK_BELOW_THRESHOLD' && n.body.includes('AB_NEG'),
      );
      expect(thresholdNotifs).toHaveLength(1);
    });
  });

  describe('Centre de notifications (EF-M6-03)', () => {
    it('compteur de non-lues, marquage individuel et global, isolation par utilisateur', async () => {
      const before = await request(server)
        .get('/api/v1/notifications?unread=true')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
      expect(before.body.meta.unread).toBeGreaterThan(0);
      const first = before.body.data[0];

      await request(server)
        .post(`/api/v1/notifications/${first.id}/read`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
      // Une notification d'autrui (ou déjà lue) → 404, pas de fuite
      await request(server)
        .post(`/api/v1/notifications/${first.id}/read`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(404);

      const all = await request(server)
        .post('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
      expect(all.body.updated).toBeGreaterThanOrEqual(0);

      const after = await request(server)
        .get('/api/v1/notifications?unread=true')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
      expect(after.body.meta.unread).toBe(0);
    });
  });

  describe('Audit (EF-M5-01/02/03)', () => {
    let auditedReservationId: string;

    it("l'intercepteur journalise les mutations avec auteur ; les routes auth sans corps", async () => {
      auditedReservationId = await createReservation(1);
      await request(server)
        .post(`/api/v1/reservations/${auditedReservationId}/confirm`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(200);
      await settle();

      const confirmEntry = await prisma.auditLog.findFirst({
        where: { entityId: auditedReservationId, action: { contains: 'confirm' } },
      });
      expect(confirmEntry).not.toBeNull();
      expect(confirmEntry!.actorId).toBe(managerAUserId);
      expect(confirmEntry!.entity).toBe('reservations');

      // Les inscriptions/logins sont tracés SANS corps (aucun secret, même rédigé)
      const authEntry = await prisma.auditLog.findFirst({
        where: { action: { contains: '/auth/' } },
      });
      expect(authEntry).not.toBeNull();
      expect(authEntry!.after).toBeNull();
      // Aucun hash de mot de passe nulle part dans l'audit
      const leak = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT count(*)::bigint AS count FROM "AuditLog" WHERE after::text ILIKE '%argon2%' OR after::text ILIKE '%MotDePasse%'`,
      );
      expect(Number(leak[0].count)).toBe(0);
    });

    it('toute violation de propriété produit une entrée ACCESS_DENIED', async () => {
      await request(server)
        .get(`/api/v1/reservations/${auditedReservationId}`)
        .set('Authorization', `Bearer ${managerBToken}`)
        .expect(403);
      await settle();

      const denied = await prisma.auditLog.findFirst({
        where: { action: 'ACCESS_DENIED', entityId: { contains: auditedReservationId } },
        orderBy: { createdAt: 'desc' },
      });
      expect(denied).not.toBeNull();
    });

    it('GET /audit : admin libre ; gestionnaire limité à son périmètre ; médecin refusé', async () => {
      const admin = await request(server)
        .get(`/api/v1/audit?entity=reservations&entityId=${auditedReservationId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(admin.body.data.length).toBeGreaterThan(0);

      // Gestionnaire de la banque concernée : OK
      await request(server)
        .get(`/api/v1/audit?entity=reservations&entityId=${auditedReservationId}`)
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(200);
      // Gestionnaire d'une autre banque : refusé
      await request(server)
        .get(`/api/v1/audit?entity=reservations&entityId=${auditedReservationId}`)
        .set('Authorization', `Bearer ${managerBToken}`)
        .expect(403);
      // Gestionnaire sans ciblage : refusé
      await request(server)
        .get('/api/v1/audit')
        .set('Authorization', `Bearer ${managerAToken}`)
        .expect(403);
      // Médecin : rôle refusé
      await request(server)
        .get('/api/v1/audit')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(403);
    });

    it('le journal est append-only : UPDATE et DELETE sont bloqués par la base', async () => {
      const entry = await prisma.auditLog.findFirst();
      expect(entry).not.toBeNull();
      await expect(
        prisma.auditLog.update({ where: { id: entry!.id }, data: { action: 'FALSIFIE' } }),
      ).rejects.toThrow(/append-only/);
      await expect(prisma.auditLog.delete({ where: { id: entry!.id } })).rejects.toThrow(
        /append-only/,
      );
    });
  });
});
