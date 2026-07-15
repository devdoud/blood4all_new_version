import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { AccountStatus } from '@prisma/client';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { RequestWithUser } from './auth-user';

/**
 * Exige un compte ACTIVE (validé par l'admin). Un compte PENDING_VALIDATION
 * peut se connecter et consulter son profil, mais pas opérer (stock, réservations).
 */
@Injectable()
export class ActiveStatusGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (user && user.status !== AccountStatus.ACTIVE) {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        "Votre compte est en attente de validation. Vous serez notifié dès l'activation.",
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
