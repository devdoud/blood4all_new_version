import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AccountStatus } from '@prisma/client';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, RequestWithUser } from './auth-user';
import { IS_PUBLIC_KEY } from './decorators';

export interface AccessTokenPayload {
  sub: string;
  role: string;
}

/**
 * Guard global (plan §3.2) : toute route exige un Bearer valide, sauf @Public().
 * L'utilisateur est rechargé depuis la base à chaque requête : une suspension
 * ou un rejet prend effet immédiatement (403), sans attendre l'expiration du JWT.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractBearer(request);
    if (!token) {
      throw new AppException(
        ErrorCodes.UNAUTHENTICATED,
        'Authentification requise.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new AppException(
        ErrorCodes.UNAUTHENTICATED,
        'Session expirée ou invalide. Veuillez vous reconnecter.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { doctorProfile: true, bankStaff: true, donorProfile: true },
    });
    if (!user) {
      throw new AppException(
        ErrorCodes.UNAUTHENTICATED,
        'Compte introuvable.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (user.status === AccountStatus.SUSPENDED || user.status === AccountStatus.REJECTED) {
      throw new AppException(
        ErrorCodes.ACCOUNT_SUSPENDED,
        'Ce compte est suspendu. Contactez le support Blood4All.',
        HttpStatus.FORBIDDEN,
      );
    }

    const authUser: AuthUser = {
      id: user.id,
      role: user.role,
      status: user.status,
      doctor: user.doctorProfile
        ? {
            profileId: user.doctorProfile.id,
            trustLevel: user.doctorProfile.trustLevel,
            reservationSuspended: user.doctorProfile.reservationSuspended,
          }
        : null,
      bank: user.bankStaff
        ? { bankId: user.bankStaff.bankId, isManager: user.bankStaff.isManager }
        : null,
      donorProfileId: user.donorProfile?.id ?? null,
    };
    request.user = authUser;
    return true;
  }

  private extractBearer(request: RequestWithUser): string | null {
    const header = request.headers['authorization'];
    if (typeof header !== 'string') {
      return null;
    }
    const [scheme, token] = header.split(' ');
    return scheme === 'Bearer' && token ? token : null;
  }
}
