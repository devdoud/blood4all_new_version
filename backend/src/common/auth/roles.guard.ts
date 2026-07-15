import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { RequestWithUser } from './auth-user';
import { ROLES_KEY } from './decorators';

/** Guard global : applique @Roles(...) quand le décorateur est présent. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (!user || !required.includes(user.role)) {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        "Vous n'avez pas les droits nécessaires pour cette action.",
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
