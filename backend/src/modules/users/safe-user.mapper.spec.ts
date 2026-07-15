import { AccountStatus, Role } from '@prisma/client';
import { toSafeUser } from './safe-user.mapper';
import { UserFull } from './user.types';

describe('toSafeUser — DTO de sortie (ENF-SEC-04)', () => {
  const baseUser: UserFull = {
    id: 'u1',
    role: Role.DOCTOR,
    email: 'doc@example.com',
    phone: '22997000001',
    passwordHash: '$argon2id$secret-hash',
    status: AccountStatus.PENDING_VALIDATION,
    failedLogins: 3,
    lockedUntil: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    doctorProfile: {
      id: 'd1',
      userId: 'u1',
      firstName: 'Ayo',
      lastName: 'Kossou',
      hospital: 'CNHU',
      nationalOrderNo: 'NUM/0001/ONMB',
      trustLevel: 0,
      reverifyDueAt: null,
      reservationSuspended: false,
      credentialFileUrl: 'https://storage/private/card.jpg',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    donorProfile: null,
    bankStaff: null,
  };

  it('ne contient jamais passwordHash ni les compteurs internes', () => {
    const safe = toSafeUser(baseUser);
    const json = JSON.stringify(safe);
    expect(json).not.toContain('argon2');
    expect(json).not.toContain('passwordHash');
    expect(json).not.toContain('failedLogins');
    expect(json).not.toContain('lockedUntil');
    expect(Object.keys(safe)).toEqual([
      'id',
      'role',
      'status',
      'email',
      'phone',
      'doctorProfile',
      'bank',
      'donorProfile',
    ]);
  });

  it('expose le niveau de confiance du médecin', () => {
    expect(toSafeUser(baseUser).doctorProfile?.trustLevel).toBe(0);
  });
});
