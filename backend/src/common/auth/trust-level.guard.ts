import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { RequestWithUser } from './auth-user';
import { MIN_TRUST_KEY } from './decorators';

/**
 * Applique @MinTrustLevel(n) : réservé aux médecins dont le niveau de confiance
 * (annexe A.3 du cahier des charges) atteint le seuil. Un T0 (non vérifié) ne peut
 * ni rechercher ni réserver — c'est le verrou central anti « faux médecin ».
 */
@Injectable()
export class TrustLevelGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const minLevel = this.reflector.getAllAndOverride<number | undefined>(MIN_TRUST_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (minLevel === undefined) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (!user || user.role !== Role.DOCTOR || !user.doctor) {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        'Cette action est réservée aux médecins.',
        HttpStatus.FORBIDDEN,
      );
    }
    if (user.doctor.trustLevel < minLevel) {
      throw new AppException(
        ErrorCodes.INSUFFICIENT_TRUST,
        "Votre compte est en attente de vérification. Vous serez notifié dès l'activation (délai cible : 48 h ouvrées).",
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
