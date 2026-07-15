import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AppException } from '../errors/app.exception';
import { AuthUser } from './auth-user';
import { TrustLevelGuard } from './trust-level.guard';

function makeContext(user: AuthUser | undefined): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

function doctorUser(trustLevel: number): AuthUser {
  return {
    id: 'u1',
    role: Role.DOCTOR,
    status: 'ACTIVE',
    doctor: { profileId: 'd1', trustLevel, reservationSuspended: false },
    bank: null,
    donorProfileId: null,
  };
}

describe('TrustLevelGuard — verrou anti « faux médecin » (annexe A.3)', () => {
  function guardWithMinLevel(level: number | undefined): TrustLevelGuard {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(level),
    } as unknown as Reflector;
    return new TrustLevelGuard(reflector);
  }

  it('laisse passer les routes sans @MinTrustLevel', () => {
    expect(guardWithMinLevel(undefined).canActivate(makeContext(undefined))).toBe(true);
  });

  it('bloque un médecin T0 (non vérifié) — 403 INSUFFICIENT_TRUST', () => {
    expect(() => guardWithMinLevel(1).canActivate(makeContext(doctorUser(0)))).toThrow(
      AppException,
    );
    try {
      guardWithMinLevel(1).canActivate(makeContext(doctorUser(0)));
    } catch (e) {
      expect((e as AppException).code).toBe('INSUFFICIENT_TRUST');
      expect((e as AppException).getStatus()).toBe(403);
    }
  });

  it('laisse passer un médecin T1 pour un seuil à 1', () => {
    expect(guardWithMinLevel(1).canActivate(makeContext(doctorUser(1)))).toBe(true);
  });

  it('bloque un T1 sur une route exigeant T2 (confirmation automatique)', () => {
    expect(() => guardWithMinLevel(2).canActivate(makeContext(doctorUser(1)))).toThrow(
      AppException,
    );
  });

  it('bloque un non-médecin même authentifié (donneur)', () => {
    const donor: AuthUser = {
      id: 'u2',
      role: Role.DONOR,
      status: 'ACTIVE',
      doctor: null,
      bank: null,
      donorProfileId: 'dp1',
    };
    expect(() => guardWithMinLevel(1).canActivate(makeContext(donor))).toThrow(AppException);
  });
});
