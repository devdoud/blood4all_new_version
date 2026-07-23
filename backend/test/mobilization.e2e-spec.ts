// Tests d'intégration du lot B8 — mobilisation des donneurs (Volet 2, D2).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://blood4all:blood4all@localhost:5433/blood4all_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-0123456789abcdef';

import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountStatus, DonorState, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { newId } from '../src/common/ids';
import { ReactivationService } from '../src/modules/donors/jobs/reactivation.service';
import { PendingSolicitationDispatchService } from '../src/modules/solicitation/pending-solicitation-dispatch.service';
import { SolicitationService } from '../src/modules/solicitation/solicitation.service';
import { TensionAlertResolveService } from '../src/modules/tension-alerts/jobs/tension-alert-resolve.service';
import { TensionAlertTriggerService } from '../src/modules/tension-alerts/jobs/tension-alert-trigger.service';
import { TensionAlertsService } from '../src/modules/tension-alerts/tension-alerts.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { AppModule } from '../src/app.module';

// Ce fichier enregistre de nombreux donneurs (Argon2id volontairement coûteux
// à chaque inscription+connexion) : le timeout Jest par défaut (5 s) est trop
// court pour les tests qui en créent plusieurs à la suite. Un timeout court
// dépassé n'annule pas les promesses en vol — elles continuent d'écrire en base
// et polluent le test suivant (constaté sur le test de dispatch) ; on l'évite
// en donnant une marge large à l'ensemble du fichier plutôt qu'au cas par cas.
jest.setTimeout(30_000);

const DAY = 24 * 3600_000;
const PASSWORD = 'MotDePasse!229';
// Cotonou et un point à ~2 km (toujours dans un rayon de 25 km) ; Porto-Novo à ~30 km (hors rayon).
const COTONOU = { lat: 6.3703, lng: 2.3912 };
const NEAR_COTONOU = { lat: 6.39, lng: 2.41 };
const PORTO_NOVO = { lat: 6.4969, lng: 2.6289 };

describe('Mobilisation des donneurs (B8, intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;

  let bankId: string;
  let managerToken: string;
  let bank2Id: string;
  let manager2Token: string;
  let adminToken: string;
  let donorNowId: string;
  let donorNowToken: string;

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
    const id = res.body.bank.id as string;
    await prisma.user.update({ where: { email }, data: { status: AccountStatus.ACTIVE } });
    await prisma.bloodBank.update({ where: { id }, data: { status: AccountStatus.ACTIVE } });
    return { bankId: id, token: await login(email) };
  }

  async function registerDonor(
    email: string,
    phone: string,
    opts: {
      commune?: string;
      declaredGroup?: string;
      consentAlerts?: boolean;
      coords?: { lat: number; lng: number };
      nextEligibleAt?: Date | null;
      state?: DonorState;
    } = {},
  ): Promise<{ id: string; token: string }> {
    await request(server)
      .post('/api/v1/auth/register/donor')
      .send({
        firstName: 'Test',
        lastName: 'Donneur',
        email,
        phone,
        password: PASSWORD,
        commune: opts.commune ?? 'Cotonou',
        declaredGroup: opts.declaredGroup ?? 'O_POS',
        consentAlerts: opts.consentAlerts ?? true,
      })
      .expect(201);
    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { donorProfile: true },
    });
    const donorId = user.donorProfile!.id;
    const coords = opts.coords ?? COTONOU;
    await prisma.donorProfile.update({
      where: { id: donorId },
      data: {
        latitude: coords.lat,
        longitude: coords.lng,
        nextEligibleAt: opts.nextEligibleAt === undefined ? null : opts.nextEligibleAt,
        state: opts.state,
      },
    });
    return { id: donorId, token: await login(email) };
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
      'TRUNCATE "User", "RefreshToken", "PasswordResetToken", "DoctorProfile", "VerificationEvidence", "BloodBank", "BankStaff", "DonorProfile", "StockLot", "StockMovement", "StockThreshold", "Reservation", "Notification", "AuditLog", "Donation", "Appointment", "TensionAlert", "TensionAlertSolicitation", "PendingSolicitation", "DonorBadge", "ContentArticle" CASCADE',
    );

    const bank = await registerActiveBank('CNTS Cotonou', 'mob-bank-a@example.com', '22921000061', COTONOU);
    bankId = bank.bankId;
    managerToken = bank.token;

    const bank2 = await registerActiveBank(
      'CDTS Proche',
      'mob-bank-b@example.com',
      '22921000062',
      NEAR_COTONOU,
    );
    bank2Id = bank2.bankId;
    manager2Token = bank2.token;

    await prisma.user.create({
      data: {
        id: newId(),
        role: Role.ADMIN,
        email: 'mob-admin@example.com',
        phone: '22990000061',
        passwordHash: await argon2.hash(PASSWORD),
        status: AccountStatus.ACTIVE,
      },
    });
    adminToken = await login('mob-admin@example.com');

    const donorNow = await registerDonor('mob-donor-now@example.com', '22997000061', {
      nextEligibleAt: null, // éligible immédiatement
    });
    donorNowId = donorNow.id;
    donorNowToken = donorNow.token;
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  describe('RBAC', () => {
    it('GET /tension-alerts/active réservé aux donneurs', async () => {
      await request(server)
        .get('/api/v1/tension-alerts/active')
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(403);
    });

    it('POST /tension-alerts réservé banque/admin', async () => {
      await request(server)
        .post('/api/v1/tension-alerts')
        .set('Authorization', `Bearer ${donorNowToken}`)
        .send({ bankId, product: 'CGR', bloodGroup: 'O_POS', targetUnits: 5 })
        .expect(403);
    });

    it('POST /content réservé admin ; GET /content ouvert à tous', async () => {
      await request(server)
        .post('/api/v1/content')
        .set('Authorization', `Bearer ${donorNowToken}`)
        .send({ category: 'faq', title: 'Test', body: 'Contenu de test suffisamment long.' })
        .expect(403);
      await request(server)
        .get('/api/v1/content')
        .set('Authorization', `Bearer ${donorNowToken}`)
        .expect(200);
    });
  });

  describe('Ciblage et sollicitation (EF-M9-01/02/03)', () => {
    let alertId: string;
    let donorSoonId: string;
    let donorFarId: string;

    it('déclenchement manuel : la banque ne peut agir que pour elle-même', async () => {
      await request(server)
        .post('/api/v1/tension-alerts')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ bankId: bank2Id, product: 'CGR', bloodGroup: 'O_POS', targetUnits: 5 })
        .expect(403);

      const res = await request(server)
        .post('/api/v1/tension-alerts')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ bankId, product: 'CGR', bloodGroup: 'O_POS', targetUnits: 5, radiusKm: 25 })
        .expect(201);
      alertId = res.body.id;
      expect(res.body.status).toBe('ACTIVE');
    });

    it('cible : groupe exact + rayon + consentement + éligibilité — pas les autres', async () => {
      // Éligible dans 10 j (< fenêtre "bientôt" de 30 j)
      const soon = await registerDonor('mob-donor-soon@example.com', '22997000062', {
        nextEligibleAt: new Date(Date.now() + 10 * DAY),
      });
      donorSoonId = soon.id;

      // Éligible dans 200 j (hors fenêtre "bientôt")
      await registerDonor('mob-donor-far@example.com', '22997000063', {
        nextEligibleAt: new Date(Date.now() + 200 * DAY),
      });

      // Mauvais groupe sanguin
      await registerDonor('mob-donor-wronggroup@example.com', '22997000064', {
        declaredGroup: 'A_NEG',
      });

      // Sans consentement
      await registerDonor('mob-donor-noconsent@example.com', '22997000065', {
        consentAlerts: false,
      });

      // PERM_DEFERRED
      await registerDonor('mob-donor-permdef@example.com', '22997000066', {
        state: DonorState.PERM_DEFERRED,
      });

      // Hors rayon (Porto-Novo, ~30 km)
      const far = await registerDonor('mob-donor-georadius@example.com', '22997000067', {
        coords: PORTO_NOVO,
      });
      donorFarId = far.id;

      const service = app.get(TensionAlertsService);
      // Cet appel est le 2e pour la même alerte : le 1er a eu lieu implicitement
      // dans le test précédent (createManual notifie aussitôt). donorNowId a donc
      // déjà été couvert et ne doit PAS être re-sollicité ici — seul donorSoonId,
      // fraîchement inscrit, est nouveau. C'est exactement le comportement attendu
      // du job périodique (toutes les 15 min tant que le breach persiste) : il ne
      // doit jamais épuiser le quota d'un donneur déjà couvert pour cette alerte.
      const result = await service.notifyCandidates(alertId, new Date());

      expect(result.eligibleNow).toBe(0); // donorNowId déjà couvert — pas re-sollicité
      expect(result.eligibleSoon).toBe(1); // donorSoonId

      const solicitedNow = await prisma.tensionAlertSolicitation.findMany({
        where: { tensionAlertId: alertId },
      });
      const solicitedIds = solicitedNow.map((s) => s.donorId);
      expect(solicitedIds).toContain(donorNowId); // couvert dès le test précédent
      expect(solicitedIds).toContain(donorSoonId);
      expect(solicitedIds).not.toContain(donorFarId);
      expect(solicitedIds).toHaveLength(2); // pas de doublon pour donorNowId

      const pending = await prisma.pendingSolicitation.findMany({
        where: { donorId: { in: [donorNowId, donorSoonId] } },
      });
      expect(pending).toHaveLength(2); // idem : un seul PendingSolicitation par donneur
      const soonPending = pending.find((p) => p.donorId === donorSoonId)!;
      expect(soonPending.title).toContain('bientôt');
    });

    it('heures de silence : la sollicitation est différée à 7h locale', async () => {
      const donor = await registerDonor('mob-donor-silence@example.com', '22997000068');
      const service = app.get(SolicitationService);

      const nightNow = new Date('2026-07-22T23:00:00.000Z'); // ~minuit locale (UTC+1)
      const result = await service.solicit(
        [donor.id],
        'tension_alert',
        { title: 'Test silence', body: 'Corps du message' },
        nightNow,
      );
      expect(result.solicited).toContain(donor.id);

      const pending = await prisma.pendingSolicitation.findFirst({
        where: { donorId: donor.id, title: 'Test silence' },
      });
      expect(pending).not.toBeNull();
      expect(pending!.sendAt.getTime()).toBeGreaterThan(nightNow.getTime());
      expect(pending!.sendAt.getUTCHours()).toBe(6); // 7h locale UTC+1 = 6h UTC
    });

    it('quota anti-fatigue : au plus 2 alertes par donneur et par mois (ENF-ETH-04)', async () => {
      const donor = await registerDonor('mob-donor-quota@example.com', '22997000069');
      const service = app.get(SolicitationService);
      const now = new Date();

      const first = await service.solicit([donor.id], 'tension_alert', { title: 'A', body: 'A' }, now);
      const second = await service.solicit([donor.id], 'tension_alert', { title: 'B', body: 'B' }, now);
      const third = await service.solicit([donor.id], 'tension_alert', { title: 'C', body: 'C' }, now);

      expect(first.solicited).toContain(donor.id);
      expect(second.solicited).toContain(donor.id);
      expect(third.skipped).toContain(donor.id); // 3e refusée par le quota

      const logCount = await prisma.solicitationLog.count({
        where: { donorId: donor.id, kind: 'tension_alert' },
      });
      expect(logCount).toBe(2);
    });

    it('dispatch : le job envoie les sollicitations échues et est idempotent', async () => {
      const dispatch = app.get(PendingSolicitationDispatchService);
      const future = new Date(Date.now() + 8 * DAY); // au-delà du report de silence éventuel

      const first = await dispatch.run(future);
      expect(first.dispatched).toBeGreaterThanOrEqual(1);

      const notif = await prisma.notification.findFirst({
        where: { userId: (await prisma.user.findUniqueOrThrow({ where: { email: 'mob-donor-now@example.com' } })).id, type: 'TENSION_ALERT' },
      });
      expect(notif).not.toBeNull();

      const second = await dispatch.run(future);
      expect(second.dispatched).toBe(0); // déjà marqué sentAt — idempotent
    });
  });

  describe('Arbitrage (EF-M9-03) — la plus critique gagne', () => {
    it('un donneur déjà sollicité pour une alerte plus critique n’est pas re-sollicité pour une alerte moins critique', async () => {
      const donor = await registerDonor('mob-donor-arbitration@example.com', '22997000070', {
        declaredGroup: 'B_NEG',
      });

      // La création (POST /tension-alerts) sollicite déjà automatiquement les
      // candidats (EF-M9-01, `createManual` appelle `notifyCandidates`) — c'est
      // donc CE double appel séquentiel qui doit, à lui seul, produire l'arbitrage :
      // aucun appel manuel supplémentaire n'est nécessaire ni souhaitable ici.
      const critical = await request(server)
        .post('/api/v1/tension-alerts')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ bankId, product: 'CGR', bloodGroup: 'B_NEG', targetUnits: 20 })
        .expect(201);
      const minor = await request(server)
        .post('/api/v1/tension-alerts')
        .set('Authorization', `Bearer ${manager2Token}`)
        .send({ bankId: bank2Id, product: 'CGR', bloodGroup: 'B_NEG', targetUnits: 3 })
        .expect(201);

      const minorSolicitations = await prisma.tensionAlertSolicitation.findMany({
        where: { tensionAlertId: minor.body.id, donorId: donor.id },
      });
      expect(minorSolicitations).toHaveLength(0); // écarté : déjà couvert par l'alerte critique

      const criticalSolicitations = await prisma.tensionAlertSolicitation.findMany({
        where: { tensionAlertId: critical.body.id, donorId: donor.id },
      });
      expect(criticalSolicitations).toHaveLength(1);
    });
  });

  describe('Réponse, progression et clôture (EF-M9-04/06)', () => {
    let alertId: string;
    let donorId: string;
    let donorToken: string;

    it('GET /tension-alerts/active expose l’alerte au donneur concerné', async () => {
      const donor = await registerDonor('mob-donor-respond@example.com', '22997000071', {
        declaredGroup: 'AB_POS',
      });
      donorId = donor.id;
      donorToken = donor.token;

      const alert = await request(server)
        .post('/api/v1/tension-alerts')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ bankId, product: 'CGR', bloodGroup: 'AB_POS', targetUnits: 2 })
        .expect(201);
      alertId = alert.body.id;

      const active = await request(server)
        .get('/api/v1/tension-alerts/active')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      expect(active.body.some((a: { id: string }) => a.id === alertId)).toBe(true);
    });

    it('respond crée un rendez-vous rattaché à l’alerte (verrou ENF-ETH-03 toujours actif)', async () => {
      const res = await request(server)
        .post(`/api/v1/tension-alerts/${alertId}/respond`)
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ slotAt: new Date(Date.now() + 3 * DAY) })
        .expect(201);
      expect(res.body.origin).toBe('alert');
      expect(res.body.tensionAlertId).toBe(alertId);
      expect(res.body.bankId).toBe(bankId);

      const appointmentId = res.body.id as string;

      // Le don COLLECTED rattaché incrémente la progression de l'alerte.
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ donorProfileId: donorId, type: 'VOLUNTARY', outcome: 'COLLECTED', appointmentId })
        .expect(201);

      const alertAfter = await prisma.tensionAlert.findUniqueOrThrow({ where: { id: alertId } });
      expect(alertAfter.collectedUnits).toBe(1);
    });

    it('clôture : le stock revenu au-dessus du seuil résout l’alerte et remercie les donneurs sollicités', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankId}/thresholds`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ items: [{ product: 'CGR', bloodGroup: 'AB_POS', minUnits: 1 }] })
        .expect(201);
      await request(server)
        .post(`/api/v1/banks/${bankId}/stock`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          product: 'CGR',
          bloodGroup: 'AB_POS',
          quantity: 5,
          collectedAt: new Date(Date.now() - DAY),
        })
        .expect(201);

      // Sollicitation directe (hors radius/consent, pour garantir la présence en base
      // avant de tester le remerciement de clôture) :
      const solicitation = app.get(SolicitationService);
      await solicitation.solicit([donorId], 'reactivation', { title: 'x', body: 'x' }); // no-op différent kind
      await prisma.tensionAlertSolicitation.upsert({
        where: { tensionAlertId_donorId: { tensionAlertId: alertId, donorId } },
        create: { id: 'tas-resolve-test-000000000001', tensionAlertId: alertId, donorId },
        update: {},
      });

      const resolveJob = app.get(TensionAlertResolveService);
      const result = await resolveJob.run(new Date());
      expect(result.resolved).toBeGreaterThanOrEqual(1);

      const alertAfter = await prisma.tensionAlert.findUniqueOrThrow({ where: { id: alertId } });
      expect(alertAfter.status).toBe('RESOLVED');
      expect(alertAfter.resolvedAt).not.toBeNull();

      const donorUser = await prisma.user.findUniqueOrThrow({
        where: { email: 'mob-donor-respond@example.com' },
      });
      const thankYou = await prisma.notification.findFirst({
        where: { userId: donorUser.id, type: 'TENSION_ALERT_RESOLVED' },
      });
      expect(thankYou).not.toBeNull();
    });

    it('une alerte échue sans résolution expire silencieusement (pas de remerciement)', async () => {
      const expiring = await prisma.tensionAlert.create({
        data: {
          id: 'tension-expiring-test-00000001',
          bankId,
          product: 'CGR',
          bloodGroup: 'A_NEG',
          targetUnits: 5,
          expiresAt: new Date(Date.now() - DAY),
        },
      });
      const resolveJob = app.get(TensionAlertResolveService);
      await resolveJob.run(new Date());

      const after = await prisma.tensionAlert.findUniqueOrThrow({ where: { id: expiring.id } });
      expect(after.status).toBe('EXPIRED');
      expect(after.resolvedAt).toBeNull();
    });
  });

  describe('Déclenchement automatique (EF-M9-01) sur seuil', () => {
    it('un breach de seuil crée ou rafraîchit une alerte ACTIVE avec le bon déficit', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankId}/thresholds`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ items: [{ product: 'CGR', bloodGroup: 'B_POS', minUnits: 10 }] })
        .expect(201);
      // Aucun stock B_POS enregistré → disponible = 0 < 10 → déficit de 10.

      const trigger = app.get(TensionAlertTriggerService);
      await trigger.run(new Date());

      const alert = await prisma.tensionAlert.findFirst({
        where: { bankId, product: 'CGR', bloodGroup: 'B_POS', status: 'ACTIVE' },
      });
      expect(alert).not.toBeNull();
      expect(alert!.targetUnits).toBe(10);
    });
  });

  describe('Badges — jalons de reconnaissance (EF-M10-01, ENF-ETH-02)', () => {
    it('un don ajourné compte pour le jalon « démarche » au même titre qu’un don collecté', async () => {
      const donor = await registerDonor('mob-donor-badges@example.com', '22997000072');

      // 1re visite : ajournée temporairement — compte quand même pour MILESTONE_1.
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          donorProfileId: donor.id,
          type: 'VOLUNTARY',
          outcome: 'DEFERRED_TEMP',
          returnDate: new Date(Date.now() + 90 * DAY),
        })
        .expect(201);

      let badges = await request(server)
        .get('/api/v1/donors/me/badges')
        .set('Authorization', `Bearer ${donor.token}`)
        .expect(200);
      expect(badges.body.map((b: { badgeCode: string }) => b.badgeCode)).toContain('MILESTONE_1');

      // Lever l'ajournement pour pouvoir enregistrer 2 visites de plus.
      await prisma.donorProfile.update({
        where: { id: donor.id },
        data: { deferredUntil: null, state: 'REGISTERED' },
      });
      for (let i = 0; i < 2; i++) {
        await request(server)
          .post(`/api/v1/banks/${bankId}/donations`)
          .set('Authorization', `Bearer ${managerToken}`)
          .send({ donorProfileId: donor.id, type: 'VOLUNTARY', outcome: 'COLLECTED' })
          .expect(201);
      }

      badges = await request(server)
        .get('/api/v1/donors/me/badges')
        .set('Authorization', `Bearer ${donor.token}`)
        .expect(200);
      const codes = badges.body.map((b: { badgeCode: string }) => b.badgeCode);
      expect(codes).toContain('MILESTONE_1');
      expect(codes).toContain('MILESTONE_3'); // 3 visites au total (1 ajournée + 2 collectées)
      expect(codes).not.toContain('MILESTONE_5');
    });
  });

  describe('Réactivation (donor.reactivation, EF-M9-07)', () => {
    it('sollicite les donneurs INACTIVE avec consentement, respecte le quota 1/90j', async () => {
      const donor = await registerDonor('mob-donor-inactive@example.com', '22997000073', {
        state: DonorState.INACTIVE,
      });

      const reactivation = app.get(ReactivationService);
      const first = await reactivation.run(new Date());
      expect(first.solicited).toBeGreaterThanOrEqual(1);

      const pending = await prisma.pendingSolicitation.findFirst({
        where: { donorId: donor.id, kind: 'reactivation' },
      });
      expect(pending).not.toBeNull();

      const second = await reactivation.run(new Date());
      const logCount = await prisma.solicitationLog.count({
        where: { donorId: donor.id, kind: 'reactivation' },
      });
      expect(logCount).toBe(1); // quota 1/90j — le 2e passage n'ajoute rien
      void second;
    });
  });

  describe('Contenus éducatifs (EF-M13-01/04)', () => {
    let articleId: string;

    it('un brouillon créé par l’admin est invisible du grand public tant qu’il n’est pas publié', async () => {
      const created = await request(server)
        .post('/api/v1/content')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ category: 'myths', title: 'Le sang est-il vendu ?', body: 'Non — explication détaillée ici.' })
        .expect(201);
      articleId = created.body.id;
      expect(created.body.published).toBe(false);

      const publicList = await request(server)
        .get('/api/v1/content?category=myths')
        .set('Authorization', `Bearer ${donorNowToken}`)
        .expect(200);
      expect(publicList.body.some((a: { id: string }) => a.id === articleId)).toBe(false);
    });

    it('la publication le rend visible', async () => {
      await request(server)
        .patch(`/api/v1/content/${articleId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ published: true })
        .expect(200);

      const publicList = await request(server)
        .get('/api/v1/content?category=myths')
        .set('Authorization', `Bearer ${donorNowToken}`)
        .expect(200);
      expect(publicList.body.some((a: { id: string }) => a.id === articleId)).toBe(true);
    });
  });
});
