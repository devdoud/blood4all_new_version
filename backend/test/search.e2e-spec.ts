// Tests d'intégration du lot B3 — recherche géolocalisée (PostGIS réel).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://blood4all:blood4all@localhost:5433/blood4all_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-0123456789abcdef';

import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountStatus } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { AppModule } from '../src/app.module';

const DAY = 24 * 3600_000;
const HOUR = 3600_000;
const PASSWORD = 'MotDePasse!229';

// Repères géographiques réels : Cotonou ↔ Porto-Novo ≈ 30 km
const COTONOU = { lat: 6.3703, lng: 2.3912 };
const PORTO_NOVO = { lat: 6.4969, lng: 2.6289 };

describe('Recherche & géolocalisation (B3, intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;

  let bankCotonouId: string;
  let bankPortoNovoId: string;
  let doctorT1Token: string;
  let doctorT0Token: string;
  let donorToken: string;
  let bankToken: string;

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
    await prisma.user.update({
      where: { email },
      data: { status: AccountStatus.ACTIVE },
    });
    await prisma.bloodBank.update({
      where: { id: bankId },
      data: { status: AccountStatus.ACTIVE },
    });
    return { bankId, token: await login(email) };
  }

  async function addLot(
    bankId: string,
    token: string,
    lot: {
      product: string;
      bloodGroup: string;
      quantity: number;
      collectedAt?: Date;
      expiresAt?: Date;
    },
  ): Promise<void> {
    await request(server)
      .post(`/api/v1/banks/${bankId}/stock`)
      .set('Authorization', `Bearer ${token}`)
      .send({ collectedAt: new Date(Date.now() - DAY), ...lot })
      .expect(201);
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
      'TRUNCATE "User", "RefreshToken", "PasswordResetToken", "DoctorProfile", "VerificationEvidence", "BloodBank", "BankStaff", "DonorProfile", "StockLot", "StockMovement", "StockThreshold", "SearchWatch" CASCADE',
    );

    // Deux banques actives géolocalisées + une banque PENDING à Cotonou
    const cotonou = await registerActiveBank(
      'CNTS Cotonou',
      'search-bank-a@example.com',
      '22921000021',
      COTONOU,
    );
    bankCotonouId = cotonou.bankId;
    bankToken = cotonou.token;

    const portoNovo = await registerActiveBank(
      'CDTS Porto-Novo',
      'search-bank-b@example.com',
      '22921000022',
      PORTO_NOVO,
    );
    bankPortoNovoId = portoNovo.bankId;

    await request(server)
      .post('/api/v1/auth/register/bank')
      .send({
        name: 'Banque non validée',
        address: 'Cotonou centre',
        latitude: COTONOU.lat,
        longitude: COTONOU.lng,
        phone: '22921000023',
        email: 'search-bank-pending@example.com',
        password: PASSWORD,
      })
      .expect(201);

    // Stock : Cotonou — A+ iso, O− compatible, un lot O+ périmant dans 12 h (exclu),
    // et du plasma AB− (pour la règle inversée). Porto-Novo — O+.
    await addLot(bankCotonouId, cotonou.token, {
      product: 'CGR',
      bloodGroup: 'A_POS',
      quantity: 3,
    });
    await addLot(bankCotonouId, cotonou.token, {
      product: 'CGR',
      bloodGroup: 'O_NEG',
      quantity: 5,
    });
    await addLot(bankCotonouId, cotonou.token, {
      product: 'CGR',
      bloodGroup: 'O_POS',
      quantity: 7,
      collectedAt: new Date(Date.now() - 41 * DAY - 12 * HOUR), // périme dans ~12 h → non réservable
    });
    await addLot(bankCotonouId, cotonou.token, {
      product: 'PFC',
      bloodGroup: 'AB_NEG',
      quantity: 4,
    });
    await addLot(bankPortoNovoId, portoNovo.token, {
      product: 'CGR',
      bloodGroup: 'O_POS',
      quantity: 6,
    });

    // Médecin T1 (vérifié) et médecin T0 (non vérifié)
    await request(server)
      .post('/api/v1/auth/register/doctor')
      .send({
        firstName: 'Ayo',
        lastName: 'Kossou',
        email: 'doctor-t1@example.com',
        phone: '22997000021',
        password: PASSWORD,
        hospital: 'CNHU',
        nationalOrderNo: 'NUM/1001/ONMB',
      })
      .expect(201);
    await prisma.user.update({
      where: { email: 'doctor-t1@example.com' },
      data: { status: AccountStatus.ACTIVE },
    });
    await prisma.doctorProfile.updateMany({
      where: { nationalOrderNo: 'NUM/1001/ONMB' },
      data: { trustLevel: 1 },
    });
    doctorT1Token = await login('doctor-t1@example.com');

    await request(server)
      .post('/api/v1/auth/register/doctor')
      .send({
        firstName: 'Sefa',
        lastName: 'Degila',
        email: 'doctor-t0@example.com',
        phone: '22997000022',
        password: PASSWORD,
        hospital: 'CHU-MEL',
        nationalOrderNo: 'NUM/1002/ONMB',
      })
      .expect(201);
    // Compte activé mais resté T0 (cas d'une rétrogradation après re-vérification expirée,
    // EF-M1-09) : c'est TrustLevelGuard qui doit bloquer, pas ActiveStatusGuard.
    await prisma.user.update({
      where: { email: 'doctor-t0@example.com' },
      data: { status: AccountStatus.ACTIVE },
    });
    doctorT0Token = await login('doctor-t0@example.com');

    await request(server)
      .post('/api/v1/auth/register/donor')
      .send({
        firstName: 'Bola',
        lastName: 'Adjovi',
        email: 'donor-search@example.com',
        phone: '22997000023',
        password: PASSWORD,
        commune: 'Cotonou',
      })
      .expect(201);
    donorToken = await login('donor-search@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Verrou anti « faux médecin » (annexe A)', () => {
    const payload = { patientGroup: 'A_POS', product: 'CGR', quantity: 2, ...COTONOU };

    it('bloque un médecin T0 non vérifié (403 INSUFFICIENT_TRUST)', async () => {
      const res = await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${doctorT0Token}`)
        .send(payload)
        .expect(403);
      expect(res.body.error.code).toBe('INSUFFICIENT_TRUST');
      expect(res.body.error.message).toContain('vérification');
    });

    it('bloque un donneur (403) et une banque (403) — la recherche est réservée aux médecins', async () => {
      await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${donorToken}`)
        .send(payload)
        .expect(403);
      await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${bankToken}`)
        .send(payload)
        .expect(403);
    });
  });

  describe('Recherche CGR (EF-M3-01/02/03/07)', () => {
    it('patient A+ à Cotonou : banques triées par distance, iso-groupe distingué, lot < 24 h exclu', async () => {
      const res = await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${doctorT1Token}`)
        .send({ patientGroup: 'A_POS', product: 'CGR', quantity: 2, ...COTONOU, radiusKm: 50 })
        .expect(200);

      expect(res.body).toHaveLength(2);
      // Tri par distance : Cotonou d'abord
      expect(res.body[0].bankId).toBe(bankCotonouId);
      expect(res.body[0].distanceKm).toBeLessThan(res.body[1].distanceKm);

      const cotonouAvail = res.body[0].availability;
      // Iso-groupe en premier (EF-M3-02)
      expect(cotonouAvail[0]).toMatchObject({ group: 'A_POS', isoGroup: true, units: 3 });
      expect(cotonouAvail).toContainEqual(
        expect.objectContaining({ group: 'O_NEG', isoGroup: false, units: 5 }),
      );
      // Le lot O+ périmant dans 12 h est exclu (Volet 1 §6.4)
      expect(cotonouAvail.some((cell: { group: string }) => cell.group === 'O_POS')).toBe(false);

      // Porto-Novo : O+ compatible pour un A+
      expect(res.body[1].availability).toContainEqual(
        expect.objectContaining({ group: 'O_POS', units: 6 }),
      );
    });

    it('rayon 10 km : seule la banque de Cotonou reste', async () => {
      const res = await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${doctorT1Token}`)
        .send({ patientGroup: 'A_POS', product: 'CGR', quantity: 2, ...COTONOU, radiusKm: 10 })
        .expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].bankId).toBe(bankCotonouId);
    });

    it('une banque PENDING n’apparaît jamais dans les résultats', async () => {
      const res = await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${doctorT1Token}`)
        .send({ patientGroup: 'A_POS', product: 'CGR', quantity: 1, ...COTONOU, radiusKm: 50 })
        .expect(200);
      const names = res.body.map((bank: { name: string }) => bank.name);
      expect(names).not.toContain('Banque non validée');
    });

    it('groupe sans stock compatible → liste vide (le client propose la veille)', async () => {
      const res = await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${doctorT1Token}`)
        .send({ patientGroup: 'B_NEG', product: 'CGR', quantity: 1, ...COTONOU, radiusKm: 50 })
        .expect(200);
      // B− ne peut recevoir que B− et O− : O_NEG dispo à Cotonou → 1 résultat attendu
      expect(res.body).toHaveLength(1);
      expect(
        res.body[0].availability.every((cell: { group: string }) => cell.group === 'O_NEG'),
      ).toBe(true);

      const empty = await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${doctorT1Token}`)
        .send({ patientGroup: 'B_NEG', product: 'ST', quantity: 1, ...COTONOU, radiusKm: 50 })
        .expect(200);
      expect(empty.body).toEqual([]);
    });

    it('PFC : règle inversée — un patient O+ trouve le plasma AB−', async () => {
      const res = await request(server)
        .post('/api/v1/search/blood')
        .set('Authorization', `Bearer ${doctorT1Token}`)
        .send({ patientGroup: 'O_POS', product: 'PFC', quantity: 1, ...COTONOU, radiusKm: 50 })
        .expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].availability).toContainEqual(
        expect.objectContaining({ group: 'AB_NEG', units: 4, isoGroup: false }),
      );
    });
  });

  describe('Carte des banques proches (EF-M3-08 — classification de l’information)', () => {
    it('un donneur voit les banques triées par distance, JAMAIS de quantités', async () => {
      const res = await request(server)
        .get(`/api/v1/banks/nearby?lat=${COTONOU.lat}&lng=${COTONOU.lng}&radiusKm=50`)
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);

      expect(res.body.length).toBe(2); // les deux actives, jamais la PENDING
      expect(res.body[0].name).toBe('CNTS Cotonou');
      expect(res.body[0].distanceKm).toBeLessThan(res.body[1].distanceKm);

      // Test d'inspection : aucune quantité de stock dans le DTO public
      const json = JSON.stringify(res.body);
      expect(json).not.toContain('units');
      expect(json).not.toContain('quantity');
      expect(json).not.toContain('available');
      expect(json).not.toContain('bloodGroup');
    });

    it('un médecin T0 peut voir la carte (info publique), mais pas les stocks', async () => {
      await request(server)
        .get(`/api/v1/banks/nearby?lat=${COTONOU.lat}&lng=${COTONOU.lng}`)
        .set('Authorization', `Bearer ${doctorT0Token}`)
        .expect(200);
    });
  });

  describe('Veille de disponibilité (EF-M3-05)', () => {
    it('un médecin T1 crée une veille valable 24 h', async () => {
      const before = Date.now();
      const res = await request(server)
        .post('/api/v1/search/watch')
        .set('Authorization', `Bearer ${doctorT1Token}`)
        .send({ patientGroup: 'B_NEG', product: 'CGR', quantity: 2, ...COTONOU })
        .expect(201);

      expect(res.body.bloodGroup).toBe('B_NEG');
      expect(res.body.radiusKm).toBe(25);
      const ttlHours = (new Date(res.body.expiresAt).getTime() - before) / 3600_000;
      expect(ttlHours).toBeGreaterThan(23.9);
      expect(ttlHours).toBeLessThan(24.1);
    });

    it('refusée à un donneur et à un médecin T0', async () => {
      const payload = { patientGroup: 'B_NEG', product: 'CGR', quantity: 2, ...COTONOU };
      await request(server)
        .post('/api/v1/search/watch')
        .set('Authorization', `Bearer ${donorToken}`)
        .send(payload)
        .expect(403);
      await request(server)
        .post('/api/v1/search/watch')
        .set('Authorization', `Bearer ${doctorT0Token}`)
        .send(payload)
        .expect(403);
    });
  });
});
