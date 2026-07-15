import {
  createParamDecorator,
  CustomDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, RequestWithUser } from './auth-user';

export const IS_PUBLIC_KEY = 'isPublic';
/** Route accessible sans jeton (auth, healthchecks, pages publiques). */
export const Public = (): CustomDecorator => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
/** Restreint la route aux rôles listés (RolesGuard). */
export const Roles = (...roles: Role[]): CustomDecorator => SetMetadata(ROLES_KEY, roles);

export const MIN_TRUST_KEY = 'minTrustLevel';
/** Niveau de confiance médecin minimal (annexe A.3) — TrustLevelGuard. */
export const MinTrustLevel = (level: 1 | 2): CustomDecorator => SetMetadata(MIN_TRUST_KEY, level);

/** Injecte l'utilisateur authentifié dans le paramètre du contrôleur. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user) {
      throw new Error('CurrentUser utilisé sur une route sans JwtAuthGuard');
    }
    return request.user;
  },
);
