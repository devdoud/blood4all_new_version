// Tests d'intégration du lot B4 — scénario de recette complet (CdC §15) + cas d'échec.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://blood4all:blood4all@localhost:5433/blood4all_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-0123456789abcdef';

import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountStatus, MovementType, ReservationStatus } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ReservationExpiryService } from '../src/modules/reservations/jobs/reservation-expiry.service';
import { DoctorTrustService } from '../src/modules/reservations/doctor-trust.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { AppModule } from '../src/app.module';

const DAY = 24 * 3600_000;
const HOUR = 3600_000;
const PASSWORD = 'MotDePasse!229';
const COTONOU = { lat: 6.3703, lng: 2.3912 };
const PORTO_NOVO = { lat: 6.4969, lng: 2.6289 };

describe('Réservations & QR (B4) — recette MVP distribution', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;

  let bankAId: string;
  let bankAToken: string; // manager banque A (Cotonou)
  let bankBId: string;
  let bankBToken: string; // manager banque B (Porto-Novo)
  let docT1Token: string; // médecin vérifié T1
  let docT2Token: string; // médecin vérifié T2
  let docT2ProfileId: string;

  const basePatient = {
    patientName: 'Kofi Mensah',
    patientAge: 34,
    patientSex: 'M' as const,
    service: 'Chirurgie',
  };

  async function login(email: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return res.body.accessToken as string;
  }

  async function registerActiveBank(
    name: string,
    email: string,
    phone: string,
    coords: { lat: number; lng: number },
  ): Promise<{ bankId: string; token: string }> {
    const res = await request(server)
      .post('/api/v1/auth/register/bank')
      .send({
        name,
        address: name,
        latitude: coords.lat,
        longitude: coords.lng,
        phone,
        email,
        password: PASSWORD,
      })
      .expect(201);
    const bankId = res.body.bank.id as string;
    await prisma.user.update({ where: { email }, data: { status: AccountStatus.ACTIVE } });
    await prisma.bloodBank.update({
      where: { id: bankId },
      data: { status: AccountStatus.ACTIVE },
    });
    return { bankId, token: await login(email) };
  }

  async function registerDoctor(
    email: string,
    phone: string,
    orderNo: string,
    trustLevel: 0 | 1 | 2,
  ): Promise<{ token: string; profileId: string }> {
    await request(server)
      .post('/api/v1/auth/register/doctor')
      .send({
        firstName: 'Ayo',
        lastName: 'Kossou',
        email,
        phone,
        password: PASSWORD,
        hospital: 'CNHU',
        nationalOrderNo: orderNo,
      })
      .expect(201);
    await prisma.user.update({ where: { email }, data: { status: AccountStatus.ACTIVE } });
    await prisma.doctorProfile.updateMany({
      where: { nationalOrderNo: orderNo },
      data: { trustLevel },
    });
    const profile = await prisma.doctorProfile.findUniqueOrThrow({
      where: { nationalOrderNo: orderNo },
    });
    return { token: await login(email), profileId: profile.id };
  }

  async function addLot(
    bankId: string,
    token: string,
    lot: { product: string; bloodGroup: string; quantity: number; collectedAt?: Date },
  ): Promise<string> {
    const res = await request(server)
      .post(`/api/v1/banks/${bankId}/stock`)
      .set('Authorization', `Bearer ${token}`)
      .send({ collectedAt: new Date(Date.now() - DAY), ...lot })
      .expect(201);
    return res.body.id as string;
  }

  function createReservation(
    token: string,
    payload: Partial<Record<string, unknown>>,
  ): request.Test {
    return request(server)
      .post('/api/v1/reservations')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...basePatient,
        bankId: bankAId,
        product: 'CGR',
        bloodGroup: 'A_POS',
        quantity: 1,
        urgency: 'VITAL',
        ...payload,
      });
  }

  async function searchUnits(token: string, group: string): Promise<number | null> {
    const res = await request(server)
      .post('/api/v1/search/blood')
      .set('Authorization', `Bearer ${token}`)
      .send({ patientGroup: group, product: 'CGR', quantity: 1, ...COTONOU, radiusKm: 15 })
      .expect(200);
    if (res.body.length === 0) return null;
    const cell = res.body[0].availability.find((c: { group: string }) => c.group === group);
    return cell ? (cell.units as number) : null;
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
      'TRUNCATE "User", "RefreshToken", "PasswordResetToken", "DoctorProfile", "VerificationEvidence", "BloodBank", "BankStaff", "DonorProfile", "StockLot", "StockMovement", "StockThreshold", "SearchWatch", "Reservation", "ReservationItem", "ReservationEvent", "QrToken", "ReservationFlag" CASCADE',
    );

    const bankA = await registerActiveBank(
      'CNTS Cotonou',
      'resa-bank-a@example.com',
      '22921000031',
      COTONOU,
    );
    bankAId = bankA.bankId;
    bankAToken = bankA.token;
    const bankB = await registerActiveBank(
      'CDTS Porto-Novo',
      'resa-bank-b@example.com',
      '22921000032',
      PORTO_NOVO,
    );
    bankBId = bankB.bankId;
    bankBToken = bankB.token;

    // Stock banque A : A+ (30, pour couvrir toute la suite), O− en 2 lots pour le FEFO
    await addLot(bankAId, bankAToken, { product: 'CGR', bloodGroup: 'A_POS', quantity: 30 });
    await addLot(bankAId, bankAToken, {
      product: 'CGR',
      bloodGroup: 'O_NEG',
      quantity: 2,
      collectedAt: new Date(Date.now() - 32 * DAY), // périme à J+10
    });
    await addLot(bankAId, bankAToken, { product: 'CGR', bloodGroup: 'O_NEG', quantity: 5 });
    // Stock banque B : A+ (4)
    await addLot(bankBId, bankBToken, { product: 'CGR', bloodGroup: 'A_POS', quantity: 4 });

    const docT1 = await registerDoctor(
      'resa-doc-t1@example.com',
      '22997000031',
      'NUM/2001/ONMB',
      1,
    );
    docT1Token = docT1.token;
    const docT2 = await registerDoctor(
      'resa-doc-t2@example.com',
      '22997000032',
      'NUM/2002/ONMB',
      2,
    );
    docT2Token = docT2.token;
    docT2ProfileId = docT2.profileId;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Scénario de recette de bout en bout (CdC §15)', () => {
    let reservationId: string;
    let qrJws: string;

    it('1. le médecin T1 recherche puis réserve — PENDING, TTL 2 h, stock immobilisé', async () => {
      expect(await searchUnits(docT1Token, 'A_POS')).toBe(30);

      const res = await createReservation(docT1Token, { quantity: 2 }).expect(201);
      reservationId = res.body.id;
      expect(res.body.status).toBe('PENDING');
      const ttlH = (new Date(res.body.expiresAt).getTime() - Date.now()) / HOUR;
      expect(ttlH).toBeGreaterThan(1.9);
      expect(ttlH).toBeLessThan(2.1);
      expect(res.body.qr).toBeUndefined(); // pas de QR avant confirmation

      // Le stock disponible reflète immédiatement l'immobilisation (30 − 2 = 28)
      expect(await searchUnits(docT1Token, 'A_POS')).toBe(28);
    });

    it('2. la banque voit la demande et la confirme — TTL de retrait 12 h, QR émis au médecin seul', async () => {
      const pending = await request(server)
        .get('/api/v1/reservations?status=PENDING')
        .set('Authorization', `Bearer ${bankAToken}`)
        .expect(200);
      expect(pending.body.data.some((r: { id: string }) => r.id === reservationId)).toBe(true);

      const confirmed = await request(server)
        .post(`/api/v1/reservations/${reservationId}/confirm`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .expect(200);
      expect(confirmed.body.status).toBe('CONFIRMED');
      const ttlH = (new Date(confirmed.body.expiresAt).getTime() - Date.now()) / HOUR;
      expect(ttlH).toBeGreaterThan(11.9);
      expect(ttlH).toBeLessThan(12.1);
      expect(confirmed.body.qr).toBeUndefined(); // la banque ne reçoit pas le QR

      const doctorView = await request(server)
        .get(`/api/v1/reservations/${reservationId}`)
        .set('Authorization', `Bearer ${docT1Token}`)
        .expect(200);
      expect(doctorView.body.qr.jws).toBeDefined();
      expect(doctorView.body.qr.shortCode).toHaveLength(8);
      qrJws = doctorView.body.qr.jws;
      // Le payload du QR ne contient aucune donnée patient (EF-M4-06)
      const payload = JSON.parse(Buffer.from(qrJws.split('.')[1], 'base64url').toString());
      expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'jti', 'rid']);
    });

    it('3. vérification au scan : une autre banque est refusée (403), la bonne obtient VALID + détails', async () => {
      await request(server)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${bankBToken}`)
        .send({ jws: qrJws })
        .expect(403);

      const res = await request(server)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ jws: qrJws })
        .expect(200);
      expect(res.body.verdict).toBe('VALID');
      expect(res.body.reservation.patientName).toBe('Kofi Mensah');
      expect(res.body.reservation.doctor.nationalOrderNo).toBe('NUM/2001/ONMB');
      expect(res.body.reservation.quantity).toBe(2);
    });

    it('4. retrait : stock physique décrémenté, mouvement tracé, chronologie complète', async () => {
      const res = await request(server)
        .post(`/api/v1/reservations/${reservationId}/withdraw`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ jws: qrJws })
        .expect(200);
      expect(res.body.status).toBe('WITHDRAWN');
      expect(res.body.events.map((e: { to: string }) => e.to)).toEqual([
        'PENDING',
        'CONFIRMED',
        'WITHDRAWN',
      ]);

      const lot = await prisma.stockLot.findFirst({
        where: { bankId: bankAId, bloodGroup: 'A_POS' },
      });
      expect(lot?.quantity).toBe(28);
      const movement = await prisma.stockMovement.findFirst({
        where: { lotId: lot!.id, type: MovementType.RESERVATION_WITHDRAWAL },
      });
      expect(movement?.delta).toBe(-2);
    });

    it('5. anti-rejeu : re-vérifier → ALREADY_USED ; re-retirer → 409', async () => {
      const verify = await request(server)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ jws: qrJws })
        .expect(200);
      expect(verify.body.verdict).toBe('ALREADY_USED');

      await request(server)
        .post(`/api/v1/reservations/${reservationId}/withdraw`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ jws: qrJws })
        .expect(409);
    });
  });

  describe('FEFO et libération du stock', () => {
    it('alloue les lots les plus proches de la péremption en premier, puis libère à l’annulation', async () => {
      const res = await createReservation(docT1Token, { bloodGroup: 'O_NEG', quantity: 3 }).expect(
        201,
      );
      // FEFO : 2 poches du lot J+10 + 1 poche du lot J+30
      const quantities = res.body.items.map((i: { quantity: number }) => i.quantity).sort();
      expect(quantities).toEqual([1, 2]);

      const lots = await prisma.stockLot.findMany({
        where: { bankId: bankAId, bloodGroup: 'O_NEG' },
        orderBy: { expiresAt: 'asc' },
      });
      const itemsByLot = new Map(
        res.body.items.map((i: { lotId: string; quantity: number }) => [i.lotId, i.quantity]),
      );
      expect(itemsByLot.get(lots[0].id)).toBe(2); // lot le plus urgent d'abord
      expect(itemsByLot.get(lots[1].id)).toBe(1);

      expect(await searchUnits(docT1Token, 'O_NEG')).toBe(4); // 7 − 3

      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/cancel`)
        .set('Authorization', `Bearer ${docT1Token}`)
        .expect(200);
      expect(await searchUnits(docT1Token, 'O_NEG')).toBe(7); // libéré
    });

    it('stock insuffisant → 409 INSUFFICIENT_STOCK, rien n’est créé', async () => {
      const res = await createReservation(docT1Token, { bloodGroup: 'O_NEG', quantity: 20 }).expect(
        409,
      );
      expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
      expect(await searchUnits(docT1Token, 'O_NEG')).toBe(7);
    });
  });

  describe('Sécurité du QR', () => {
    let confirmedId: string;
    let shortCode: string;
    let jws: string;

    beforeAll(async () => {
      const res = await createReservation(docT2Token, { quantity: 1 }).expect(201);
      confirmedId = res.body.id;
      await request(server)
        .post(`/api/v1/reservations/${confirmedId}/confirm`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .expect(200);
      const view = await request(server)
        .get(`/api/v1/reservations/${confirmedId}`)
        .set('Authorization', `Bearer ${docT2Token}`)
        .expect(200);
      jws = view.body.qr.jws;
      shortCode = view.body.qr.shortCode;
    });

    it('un JWS falsifié → INVALID_SIGNATURE ; un code inconnu → NOT_FOUND', async () => {
      const parts = jws.split('.');
      const tamperedPayload = Buffer.from(
        JSON.stringify({ jti: 'fake', rid: confirmedId, iat: 0, exp: 9999999999 }),
      ).toString('base64url');
      const tampered = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

      const res = await request(server)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ jws: tampered })
        .expect(200);
      expect(res.body.verdict).toBe('INVALID_SIGNATURE');

      const notFound = await request(server)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ shortCode: 'ZZZZZZZZ' })
        .expect(200);
      expect(notFound.body.verdict).toBe('NOT_FOUND');
    });

    it('le code court de secours permet vérification et retrait (EF-M4-05)', async () => {
      const verify = await request(server)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ shortCode })
        .expect(200);
      expect(verify.body.verdict).toBe('VALID');

      await request(server)
        .post(`/api/v1/reservations/${confirmedId}/withdraw`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ shortCode })
        .expect(200);
    });

    it('deux retraits concurrents avec le même QR : un seul passe', async () => {
      const res = await createReservation(docT2Token, { quantity: 1 }).expect(201);
      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/confirm`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .expect(200);
      const view = await request(server)
        .get(`/api/v1/reservations/${res.body.id}`)
        .set('Authorization', `Bearer ${docT2Token}`)
        .expect(200);

      const attempt = () =>
        request(server)
          .post(`/api/v1/reservations/${res.body.id}/withdraw`)
          .set('Authorization', `Bearer ${bankAToken}`)
          .send({ jws: view.body.qr.jws });
      const [first, second] = await Promise.all([attempt(), attempt()]);
      const statuses = [first.status, second.status].sort();
      expect(statuses).toEqual([200, 409]);
    });
  });

  describe('Confirmation automatique en urgence vitale (EF-M4-03)', () => {
    it('T2 + IMMEDIATE_VITAL → CONFIRMED immédiatement, QR disponible', async () => {
      const res = await createReservation(docT2Token, {
        urgency: 'IMMEDIATE_VITAL',
        quantity: 1,
      }).expect(201);
      expect(res.body.status).toBe('CONFIRMED');
      expect(res.body.qr.jws).toBeDefined();
      expect(res.body.events.map((e: { to: string }) => e.to)).toEqual(['PENDING', 'CONFIRMED']);
      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/cancel`)
        .set('Authorization', `Bearer ${docT2Token}`)
        .expect(200);
    });

    it('T1 + IMMEDIATE_VITAL → reste PENDING (validation humaine obligatoire)', async () => {
      const res = await createReservation(docT1Token, {
        urgency: 'IMMEDIATE_VITAL',
        quantity: 1,
      }).expect(201);
      expect(res.body.status).toBe('PENDING');
      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/cancel`)
        .set('Authorization', `Bearer ${docT1Token}`)
        .expect(200);
    });
  });

  describe('Plafonds et refus (EF-M4-10, EF-M4-03)', () => {
    let docCapsToken: string;

    beforeAll(async () => {
      const doc = await registerDoctor(
        'resa-doc-caps@example.com',
        '22997000033',
        'NUM/2003/ONMB',
        1,
      );
      docCapsToken = doc.token;
    });

    it('plafond T1 : 3 réservations actives, la 4e → 409 RESERVATION_CAP_REACHED', async () => {
      const ids: string[] = [];
      for (let i = 0; i < 3; i++) {
        const res = await createReservation(docCapsToken, { quantity: 1 }).expect(201);
        ids.push(res.body.id);
      }
      const blocked = await createReservation(docCapsToken, { quantity: 1 }).expect(409);
      expect(blocked.body.error.code).toBe('RESERVATION_CAP_REACHED');
      expect(blocked.body.error.details.cap).toBe(3);

      for (const id of ids) {
        await request(server)
          .post(`/api/v1/reservations/${id}/cancel`)
          .set('Authorization', `Bearer ${docCapsToken}`)
          .expect(200);
      }
    });

    it('plafond quotidien T1 : 5 créations en 24 h, la 6e → 409', async () => {
      // 3 déjà créées ci-dessus ; 2 de plus atteignent le plafond quotidien
      const ids: string[] = [];
      for (let i = 0; i < 2; i++) {
        const res = await createReservation(docCapsToken, { quantity: 1 }).expect(201);
        ids.push(res.body.id);
      }
      const blocked = await createReservation(docCapsToken, { quantity: 1 }).expect(409);
      expect(blocked.body.error.details.cap).toBe(5);

      for (const id of ids) {
        await request(server)
          .post(`/api/v1/reservations/${id}/cancel`)
          .set('Authorization', `Bearer ${docCapsToken}`)
          .expect(200);
      }
    });

    it('refus par la banque : motif obligatoire, stocké, stock libéré', async () => {
      const res = await createReservation(docT2Token, { quantity: 1 }).expect(201);

      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/refuse`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({})
        .expect(400); // motif manquant

      const refused = await request(server)
        .post(`/api/v1/reservations/${res.body.id}/refuse`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ reason: 'Poches réservées à une urgence interne' })
        .expect(200);
      expect(refused.body.status).toBe('REFUSED');
      expect(refused.body.refusalReason).toContain('urgence interne');
    });
  });

  describe('Expiration (EF-M4-04) et suspension automatique (annexe A.6)', () => {
    it("l'expiration libère le stock, est idempotente, et le taux d'expiration suspend le médecin", async () => {
      const docExp = await registerDoctor(
        'resa-doc-exp@example.com',
        '22997000034',
        'NUM/2004/ONMB',
        1,
      );

      const before = await searchUnits(docT1Token, 'A_POS');
      const ids: string[] = [];
      for (let i = 0; i < 3; i++) {
        const res = await createReservation(docExp.token, { quantity: 1 }).expect(201);
        ids.push(res.body.id);
      }
      expect(await searchUnits(docT1Token, 'A_POS')).toBe(before! - 3);

      // Le job d'expiration (horloge future : TTL PENDING de 2 h dépassé)
      const expiry = app.get(ReservationExpiryService);
      const first = await expiry.run(new Date(Date.now() + 3 * HOUR));
      expect(first.expired).toBeGreaterThanOrEqual(3);
      const second = await expiry.run(new Date(Date.now() + 3 * HOUR));
      expect(second.expired).toBe(0); // idempotent

      // Stock libéré
      expect(await searchUnits(docT1Token, 'A_POS')).toBe(before);

      // 3 expirations / 3 réservations > 50 % → suspension automatique
      const profile = await prisma.doctorProfile.findUniqueOrThrow({
        where: { id: docExp.profileId },
      });
      expect(profile.reservationSuspended).toBe(true);

      const blocked = await createReservation(docExp.token, { quantity: 1 }).expect(403);
      expect(blocked.body.error.message).toContain('suspendue');

      // La chronologie porte l'expiration système (acteur null)
      const detail = await request(server)
        .get(`/api/v1/reservations/${ids[0]}`)
        .set('Authorization', `Bearer ${docExp.token}`)
        .expect(200);
      expect(detail.body.events.map((e: { to: string }) => e.to)).toEqual(['PENDING', 'EXPIRED']);
    });
  });

  describe('Signalements (EF-M1-10) et promotion T2 (annexe A.5)', () => {
    it('signalements de 2 banques distinctes → gel préventif du médecin', async () => {
      const docFlag = await registerDoctor(
        'resa-doc-flag@example.com',
        '22997000035',
        'NUM/2005/ONMB',
        1,
      );

      const resA = await createReservation(docFlag.token, { quantity: 1 }).expect(201);
      const resB = await createReservation(docFlag.token, {
        bankId: bankBId,
        quantity: 1,
      }).expect(201);

      await request(server)
        .post(`/api/v1/reservations/${resA.body.id}/flag`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ reason: 'Identité du patient douteuse' })
        .expect(201);

      // Doublon par la même banque → 409
      await request(server)
        .post(`/api/v1/reservations/${resA.body.id}/flag`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .send({ reason: 'Encore' })
        .expect(409);

      // Une banque ne peut pas signaler la réservation d'une autre banque
      await request(server)
        .post(`/api/v1/reservations/${resA.body.id}/flag`)
        .set('Authorization', `Bearer ${bankBToken}`)
        .send({ reason: 'Pas ma réservation' })
        .expect(403);

      await request(server)
        .post(`/api/v1/reservations/${resB.body.id}/flag`)
        .set('Authorization', `Bearer ${bankBToken}`)
        .send({ reason: 'Comportement suspect' })
        .expect(201);

      const profile = await prisma.doctorProfile.findUniqueOrThrow({
        where: { id: docFlag.profileId },
      });
      expect(profile.reservationSuspended).toBe(true);

      await createReservation(docFlag.token, { quantity: 1 }).expect(403);
    });

    it('promotion automatique T1→T2 après 5 retraits honorés, avec preuve HISTORY_PROMOTION', async () => {
      // docT2 a déjà des retraits ; on force le compte à 5 en base pour tester le job
      await prisma.doctorProfile.update({
        where: { id: docT2ProfileId },
        data: { trustLevel: 1 },
      });
      await prisma.reservation.updateMany({
        where: { doctorId: docT2ProfileId, status: ReservationStatus.CANCELLED },
        data: { status: ReservationStatus.WITHDRAWN },
      });
      const withdrawnCount = await prisma.reservation.count({
        where: { doctorId: docT2ProfileId, status: ReservationStatus.WITHDRAWN },
      });
      for (let i = withdrawnCount; i < 5; i++) {
        await prisma.reservation.create({
          data: {
            id: `seed-withdrawn-${i}`,
            doctorId: docT2ProfileId,
            bankId: bankAId,
            patientName: 'Seed',
            patientAge: 30,
            patientSex: 'M',
            product: 'CGR',
            bloodGroup: 'A_POS',
            quantity: 1,
            urgency: 'RELATIVE',
            status: ReservationStatus.WITHDRAWN,
          },
        });
      }

      const trust = app.get(DoctorTrustService);
      const promoted = await trust.promoteEligibleDoctors();
      expect(promoted).toBeGreaterThanOrEqual(1);

      const profile = await prisma.doctorProfile.findUniqueOrThrow({
        where: { id: docT2ProfileId },
      });
      expect(profile.trustLevel).toBe(2);
      const evidence = await prisma.verificationEvidence.findFirst({
        where: { doctorId: docT2ProfileId, kind: 'HISTORY_PROMOTION' },
      });
      expect(evidence).not.toBeNull();
    });
  });

  describe('Verrous transverses', () => {
    it('un médecin ne peut pas annuler la réservation d’un autre (403)', async () => {
      const res = await createReservation(docT2Token, { quantity: 1 }).expect(201);
      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/cancel`)
        .set('Authorization', `Bearer ${docT1Token}`)
        .expect(403);
      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/cancel`)
        .set('Authorization', `Bearer ${docT2Token}`)
        .expect(200);
    });

    it('une banque ne peut pas confirmer la réservation d’une autre banque (403)', async () => {
      const res = await createReservation(docT2Token, { quantity: 1 }).expect(201);
      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/confirm`)
        .set('Authorization', `Bearer ${bankBToken}`)
        .expect(403);
      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/cancel`)
        .set('Authorization', `Bearer ${docT2Token}`)
        .expect(200);
    });

    it('transition invalide → 409 INVALID_TRANSITION (confirmer une réservation annulée)', async () => {
      const res = await createReservation(docT2Token, { quantity: 1 }).expect(201);
      await request(server)
        .post(`/api/v1/reservations/${res.body.id}/cancel`)
        .set('Authorization', `Bearer ${docT2Token}`)
        .expect(200);
      const conflict = await request(server)
        .post(`/api/v1/reservations/${res.body.id}/confirm`)
        .set('Authorization', `Bearer ${bankAToken}`)
        .expect(409);
      expect(conflict.body.error.code).toBe('INVALID_TRANSITION');
    });
  });
});
