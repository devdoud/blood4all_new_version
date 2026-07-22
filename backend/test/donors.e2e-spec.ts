// Tests d'intégration du lot B7 — socle donneur (Volet 2, D1).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://blood4all:blood4all@localhost:5433/blood4all_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-0123456789abcdef';

import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountStatus } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppointmentReminderService } from '../src/modules/appointments/jobs/appointment-reminder.service';
import { EligibilityReminderService } from '../src/modules/donors/jobs/eligibility-reminder.service';
import { LifecycleSweepService } from '../src/modules/donors/jobs/lifecycle-sweep.service';
import { SmsChannel } from '../src/modules/notifications/channels';
import { PrismaService } from '../src/prisma/prisma.service';
import { AppModule } from '../src/app.module';

const DAY = 24 * 3600_000;
const PASSWORD = 'MotDePasse!229';
const COTONOU = { lat: 6.3703, lng: 2.3912 };

class CaptureSmsChannel extends SmsChannel {
  sent: { phone: string; message: string }[] = [];
  send(phone: string, message: string): Promise<boolean> {
    this.sent.push({ phone, message });
    return Promise.resolve(true);
  }
}

describe('Socle donneur (B7, intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  const smsCapture = new CaptureSmsChannel();

  let bankId: string;
  let managerToken: string;
  let donorToken: string;
  let donorProfileId: string;

  async function login(email: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsChannel)
      .useValue(smsCapture)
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

    await prisma.$executeRawUnsafe(
      'TRUNCATE "User", "RefreshToken", "PasswordResetToken", "DoctorProfile", "VerificationEvidence", "BloodBank", "BankStaff", "DonorProfile", "StockLot", "StockMovement", "StockThreshold", "Reservation", "Notification", "AuditLog", "Donation", "Appointment" CASCADE',
    );

    const bank = await request(server)
      .post('/api/v1/auth/register/bank')
      .send({
        name: 'CNTS Cotonou',
        address: 'Cotonou',
        latitude: COTONOU.lat,
        longitude: COTONOU.lng,
        phone: '22921000051',
        email: 'donor-bank@example.com',
        password: PASSWORD,
      })
      .expect(201);
    bankId = bank.body.bank.id;
    await prisma.user.update({
      where: { email: 'donor-bank@example.com' },
      data: { status: AccountStatus.ACTIVE },
    });
    await prisma.bloodBank.update({ where: { id: bankId }, data: { status: AccountStatus.ACTIVE } });
    managerToken = await login('donor-bank@example.com');

    const donor = await request(server)
      .post('/api/v1/auth/register/donor')
      .send({
        firstName: 'Bola',
        lastName: 'Adjovi',
        email: 'donor-b7@example.com',
        phone: '22997000051',
        password: PASSWORD,
        commune: 'Cotonou',
        declaredGroup: 'O_POS',
        sex: 'F',
      })
      .expect(201);
    void donor;
    donorToken = await login('donor-b7@example.com');
    const donorUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'donor-b7@example.com' },
      include: { donorProfile: true },
    });
    donorProfileId = donorUser.donorProfile!.id;
  }, 30_000); // compilation du AppModule complet (nombreux modules) — au-delà du défaut Jest de 5 s

  afterAll(async () => {
    await app.close();
  });

  describe('RBAC', () => {
    it('les routes donneur sont réservées au rôle DONOR', async () => {
      await request(server)
        .get('/api/v1/donors/me')
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(403);
    });

    it('les routes de don sont réservées à la banque, avec BankOwnershipGuard actif', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ donorProfileId, type: 'VOLUNTARY', outcome: 'COLLECTED' })
        .expect(403);
    });
  });

  describe('Profil et éligibilité (EF-M7-01/03)', () => {
    it('un donneur sans historique est immédiatement éligible (REGISTERED)', async () => {
      const res = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      expect(res.body.state).toBe('REGISTERED');
      expect(res.body.nextEligibleAt).toBeNull();
      expect(res.body.canDonateNow).toBe(true);
    });

    it('GET /donation-sites expose la banque active, sans quantité de stock', async () => {
      const res = await request(server)
        .get(`/api/v1/donation-sites?lat=${COTONOU.lat}&lng=${COTONOU.lng}`)
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      expect(res.body[0].name).toBe('CNTS Cotonou');
      expect(JSON.stringify(res.body)).not.toContain('units');
    });
  });

  describe('Enregistrement d’un don (EF-M7-06) — pierre angulaire du volet', () => {
    it('validation : ni donorProfileId ni phone → 400 ; les deux → 400', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ type: 'VOLUNTARY', outcome: 'COLLECTED' })
        .expect(400);
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ donorProfileId, phone: '22990000000', type: 'VOLUNTARY', outcome: 'COLLECTED' })
        .expect(400);
    });

    it('DEFERRED_TEMP sans returnDate → 400 ; avec returnDate passée → 400', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ donorProfileId, type: 'VOLUNTARY', outcome: 'DEFERRED_TEMP' })
        .expect(400);
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          donorProfileId,
          type: 'VOLUNTARY',
          outcome: 'DEFERRED_TEMP',
          returnDate: new Date(Date.now() - DAY),
        })
        .expect(400);
    });

    it('don futur refusé (400)', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          donorProfileId,
          type: 'VOLUNTARY',
          outcome: 'COLLECTED',
          donatedAt: new Date(Date.now() + DAY),
        })
        .expect(400);
    });

    it('premier don COLLECTED : éligibilité recalculée (donatedAt + 56 j), état FIRST_TIME, groupe confirmé', async () => {
      const donatedAt = new Date(Date.now() - 5 * DAY);
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          donorProfileId,
          type: 'VOLUNTARY',
          outcome: 'COLLECTED',
          donatedAt,
          confirmedGroup: 'O_POS',
        })
        .expect(201);

      const eligibility = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      expect(eligibility.body.state).toBe('FIRST_TIME');
      const expectedNext = new Date(donatedAt.getTime() + 56 * DAY);
      expect(new Date(eligibility.body.nextEligibleAt).getTime()).toBe(expectedNext.getTime());
      expect(eligibility.body.canDonateNow).toBe(false);

      const me = await request(server)
        .get('/api/v1/donors/me')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      expect(me.body.confirmedGroup).toBe('O_POS');
    });
  });

  describe('Verrou ENF-ETH-03 : aucun rendez-vous avant la date d’éligibilité', () => {
    it('refuse un rendez-vous antérieur à l’éligibilité (409, date communiquée)', async () => {
      const eligibility = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);

      const tooEarly = new Date(Date.now() + 2 * DAY);
      const res = await request(server)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ bankId, slotAt: tooEarly })
        .expect(409);
      expect(res.body.error.details.eligibleFrom).toBe(eligibility.body.nextEligibleAt);
    });

    it('accepte un rendez-vous à partir de la date d’éligibilité, puis reprogramme et annule', async () => {
      const eligibility = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      const validSlot = new Date(new Date(eligibility.body.nextEligibleAt).getTime() + DAY);

      const created = await request(server)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ bankId, slotAt: validSlot })
        .expect(201);
      expect(created.body.status).toBe('SCHEDULED');

      const rescheduled = new Date(validSlot.getTime() + 3 * DAY);
      const updated = await request(server)
        .patch(`/api/v1/appointments/${created.body.id}`)
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ slotAt: rescheduled })
        .expect(200);
      expect(new Date(updated.body.slotAt).getTime()).toBe(rescheduled.getTime());

      const cancelled = await request(server)
        .patch(`/api/v1/appointments/${created.body.id}`)
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ cancel: true })
        .expect(200);
      expect(cancelled.body.status).toBe('CANCELLED');

      // Un rendez-vous non SCHEDULED ne peut plus être modifié.
      await request(server)
        .patch(`/api/v1/appointments/${created.body.id}`)
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ cancel: true })
        .expect(409);
    });

    it('un donneur ne peut pas gérer le rendez-vous d’un autre (403)', async () => {
      const other = await request(server)
        .post('/api/v1/auth/register/donor')
        .send({
          firstName: 'Autre',
          lastName: 'Donneur',
          email: 'donor-b7-other@example.com',
          phone: '22997000052',
          password: PASSWORD,
          commune: 'Cotonou',
        })
        .expect(201);
      void other;
      const otherToken = await login('donor-b7-other@example.com');

      const eligibility = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      const validSlot = new Date(new Date(eligibility.body.nextEligibleAt).getTime() + 10 * DAY);
      const appt = await request(server)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ bankId, slotAt: validSlot })
        .expect(201);

      await request(server)
        .patch(`/api/v1/appointments/${appt.body.id}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ cancel: true })
        .expect(403);
    });
  });

  describe('Rattachement d’un don à un rendez-vous', () => {
    it('un don COLLECTED référençant un rendez-vous le marque HONORED', async () => {
      const eligibility = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      const slot = new Date(new Date(eligibility.body.nextEligibleAt).getTime() + 20 * DAY);
      const appt = await request(server)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ bankId, slotAt: slot })
        .expect(201);

      // Le don est enregistré aujourd'hui (donatedAt ne peut pas être dans le futur) ;
      // seul le CRÉNEAU du rendez-vous devait respecter l'éligibilité, pas la date du don.
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          donorProfileId,
          type: 'VOLUNTARY',
          outcome: 'COLLECTED',
          appointmentId: appt.body.id,
        })
        .expect(201);

      const mine = await request(server)
        .get('/api/v1/appointments/mine')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      const honored = mine.body.find((a: { id: string }) => a.id === appt.body.id);
      expect(honored.status).toBe('HONORED');
    });

    it('deux dons en 12 mois → état REGULAR (glossaire Volet 2)', async () => {
      const eligibility = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      expect(eligibility.body.state).toBe('REGULAR');
    });
  });

  describe('Ajournement temporaire : deferredUntil remplace le calcul (plan §5.9)', () => {
    it('DEFERRED_TEMP → PAUSED, éligibilité effective = date de retour', async () => {
      const returnDate = new Date(Date.now() + 90 * DAY);
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ donorProfileId, type: 'VOLUNTARY', outcome: 'DEFERRED_TEMP', returnDate })
        .expect(201);

      const eligibility = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      expect(eligibility.body.state).toBe('PAUSED');
      expect(new Date(eligibility.body.effectiveEligibleAt).getTime()).toBe(returnDate.getTime());
      expect(eligibility.body.canDonateNow).toBe(false);

      await request(server)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ bankId, slotAt: new Date(Date.now() + 10 * DAY) })
        .expect(409);
    });
  });

  describe('Ajournement définitif : état terminal (ENF-ETH, Volet 2 §8.2)', () => {
    it('DEFERRED_PERM → PERM_DEFERRED, plus aucun rendez-vous possible, jamais recalculé', async () => {
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ donorProfileId, type: 'VOLUNTARY', outcome: 'DEFERRED_PERM' })
        .expect(201);

      const eligibility = await request(server)
        .get('/api/v1/donors/me/eligibility')
        .set('Authorization', `Bearer ${donorToken}`)
        .expect(200);
      expect(eligibility.body.state).toBe('PERM_DEFERRED');
      expect(eligibility.body.canDonateNow).toBe(false);

      await request(server)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ bankId, slotAt: new Date(Date.now() + 365 * DAY) })
        .expect(409);

      // Recalcul explicite : l'état reste terminal malgré un historique qui suggérerait FIRST_TIME.
      const donor = await prisma.donorProfile.findUniqueOrThrow({ where: { id: donorProfileId } });
      expect(donor.state).toBe('PERM_DEFERRED');
    });
  });

  describe('Profil léger SMS (M15, EF-M15-01) et conversion du don de compensation (EF-M14-01/04)', () => {
    let lightDonorId: string;
    const lightPhone = '22996000099';

    it('création d’un profil léger sans compte applicatif', async () => {
      const res = await request(server)
        .post(`/api/v1/banks/${bankId}/donors/light`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ firstName: 'Kofi', lastName: 'Sena', phone: lightPhone, commune: 'Cotonou', sex: 'M' })
        .expect(201);
      expect(res.body.smsOnly).toBe(true);
      expect(res.body.userId).toBeNull();
      expect(res.body.acquisition).toBe('SMS_IMPORT');
      lightDonorId = res.body.id;
    });

    it('un doublon de téléphone est refusé (409, avec l’id existant)', async () => {
      const res = await request(server)
        .post(`/api/v1/banks/${bankId}/donors/light`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ firstName: 'Kofi', lastName: 'Sena', phone: lightPhone, commune: 'Cotonou' })
        .expect(409);
      expect(res.body.error.details.donorProfileId).toBe(lightDonorId);
    });

    it('don de compensation par téléphone : invitation SMS envoyée, canal d’acquisition converti', async () => {
      smsCapture.sent = [];
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ phone: lightPhone, type: 'REPLACEMENT', outcome: 'COLLECTED' })
        .expect(201);

      expect(smsCapture.sent).toHaveLength(1);
      expect(smsCapture.sent[0].phone).toBe(lightPhone);
      expect(smsCapture.sent[0].message).toContain('inscription');

      const donor = await prisma.donorProfile.findUniqueOrThrow({ where: { id: lightDonorId } });
      expect(donor.acquisition).toBe('REPLACEMENT_CONVERT');
    });

    it('téléphone inconnu → 404 orientant vers la création du profil léger', async () => {
      const res = await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ phone: '22900000000', type: 'REPLACEMENT', outcome: 'COLLECTED' })
        .expect(404);
      expect(res.body.error.message).toContain('profil léger');
    });
  });

  describe('Jobs (plan §5.7) — idempotents, horloge simulée', () => {
    it('donor.eligibility-reminder notifie une fois par cycle (dédup)', async () => {
      const donor = await prisma.donorProfile.findUniqueOrThrow({ where: { id: donorProfileId } });
      // Ce donneur est PERM_DEFERRED (scénario précédent) : on utilise l'autre donneur créé plus haut.
      const other = await prisma.user.findUniqueOrThrow({
        where: { email: 'donor-b7-other@example.com' },
        include: { donorProfile: true },
      });
      await prisma.donorProfile.update({
        where: { id: other.donorProfile!.id },
        data: { nextEligibleAt: new Date(Date.now() - DAY) },
      });

      const job = app.get(EligibilityReminderService);
      const first = await job.run();
      expect(first.notified).toBeGreaterThanOrEqual(1);
      const second = await job.run();
      expect(second.notified).toBeGreaterThanOrEqual(1); // éligible toujours mais dédupliqué côté notification

      const notifs = await prisma.notification.findMany({
        where: { userId: other.id, type: 'DONOR_ELIGIBLE_AGAIN' },
      });
      expect(notifs).toHaveLength(1); // un seul enregistrement malgré 2 exécutions
      void donor;
    });

    it('donor.lifecycle-sweep bascule un donneur inactif à 19 mois sans don', async () => {
      // Un donneur INACTIF est un donneur qui a déjà donné puis n'est plus revenu —
      // sans aucun don, il reste REGISTERED indéfiniment (comportement correct du
      // domaine). On donne donc un historique à "other" avant de simuler le temps.
      const other = await prisma.user.findUniqueOrThrow({
        where: { email: 'donor-b7-other@example.com' },
        include: { donorProfile: true },
      });
      await request(server)
        .post(`/api/v1/banks/${bankId}/donations`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ donorProfileId: other.donorProfile!.id, type: 'VOLUNTARY', outcome: 'COLLECTED' })
        .expect(201);

      const future = new Date(Date.now() + 19 * 30.44 * DAY);
      const sweep = app.get(LifecycleSweepService);
      const result = await sweep.run(future);
      expect(result.updated).toBeGreaterThanOrEqual(1);

      const donor = await prisma.donorProfile.findUniqueOrThrow({ where: { id: donorProfileId } });
      // Ce donneur particulier est PERM_DEFERRED (terminal) : vérifions plutôt le donneur "other".
      const otherProfile = await prisma.donorProfile.findUniqueOrThrow({
        where: { id: other.donorProfile!.id },
      });
      expect(otherProfile.state).toBe('INACTIVE');
      expect(donor.state).toBe('PERM_DEFERRED'); // inchangé : état terminal
    });

    it('rappels de rendez-vous : J-2, jour J, et bascule MISSED des rendez-vous dépassés', async () => {
      const other = await prisma.user.findUniqueOrThrow({
        where: { email: 'donor-b7-other@example.com' },
        include: { donorProfile: true },
      });
      const otherDonorId = other.donorProfile!.id;
      await prisma.donorProfile.update({
        where: { id: otherDonorId },
        data: { deferredUntil: null, state: 'REGISTERED' },
      });

      const slotJ2 = new Date(Date.now() + 2 * DAY);
      const apptJ2 = await prisma.appointment.create({
        data: {
          id: 'appt-j2-test-0000000000000001',
          donorId: otherDonorId,
          bankId,
          slotAt: slotJ2,
          origin: 'spontaneous',
        },
      });
      const pastAppt = await prisma.appointment.create({
        data: {
          id: 'appt-past-test-000000000000001',
          donorId: otherDonorId,
          bankId,
          slotAt: new Date(Date.now() - 3 * DAY),
          origin: 'spontaneous',
        },
      });

      const job = app.get(AppointmentReminderService);
      const result = await job.run();
      expect(result.remindedJ2).toBeGreaterThanOrEqual(1);
      expect(result.missed).toBeGreaterThanOrEqual(1);

      const refreshedJ2 = await prisma.appointment.findUniqueOrThrow({
        where: { id: apptJ2.id },
      });
      expect(refreshedJ2.remindedJ2).toBe(true);

      const refreshedPast = await prisma.appointment.findUniqueOrThrow({
        where: { id: pastAppt.id },
      });
      expect(refreshedPast.status).toBe('MISSED');

      // Idempotence : un second passage ne renvoie pas de nouveau rappel J-2.
      const second = await job.run();
      expect(second.remindedJ2).toBe(0);
    });
  });
});
