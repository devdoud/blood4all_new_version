import { CanActivate, ExecutionContext, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { RequestWithUser } from './auth-user';

/**
 * Propriété de ressource (plan §3.3) : sur les routes portant un paramètre `:bankId`,
 * un agent ou gestionnaire n'agit que sur SA banque. ADMIN passe toujours.
 * Toute violation est journalisée (repris par l'audit systématique au lot B5).
 */
@Injectable()
export class BankOwnershipGuard implements CanActivate {
  private readonly logger = new Logger(BankOwnershipGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const { user, params } = request;
    const bankId = params['bankId'];
    if (!bankId) {
      return true; // pas de ressource banque dans la route
    }
    if (user?.role === Role.ADMIN) {
      return true;
    }
    if (user?.bank && user.bank.bankId === bankId) {
      return true;
    }

    this.logger.warn(`ACCESS_DENIED user=${user?.id ?? 'anonyme'} bankId=${bankId}`);
    throw new AppException(
      ErrorCodes.FORBIDDEN,
      'Vous ne pouvez pas agir sur une autre banque que la vôtre.',
      HttpStatus.FORBIDDEN,
    );
  }
}
