import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AuthUser } from '../../common/auth/auth-user';
import { AuditService } from './audit.service';

interface AuditableRequest {
  method: string;
  originalUrl?: string;
  url: string;
  ip?: string;
  params: Record<string, string>;
  body?: unknown;
  user?: AuthUser;
  route?: { path?: string };
}

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/**
 * Audit systématique (plan T-501) : toute requête mutante réussie est journalisée
 * avec son auteur, sa route et son IP. Les routes d'authentification sont tracées
 * sans corps (aucun risque de fuite d'identifiants, même rédigés).
 * L'audit métier fin (transitions, mouvements) complète via AuditService.logTx.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<AuditableRequest>();
    if (!MUTATING_METHODS.has(request.method)) {
      return next.handle();
    }

    const url = request.originalUrl ?? request.url;
    const routePath = request.route?.path ?? url;
    const isAuthRoute = routePath.includes('/auth/');
    const entity = this.entityFromPath(routePath);
    const entityId =
      request.params['id'] ?? request.params['lotId'] ?? request.params['bankId'] ?? '-';

    return next.handle().pipe(
      tap((response) => {
        void this.auditService.log({
          actorId: request.user?.id ?? null,
          action: `${request.method} ${routePath}`,
          entity,
          entityId:
            entityId !== '-' ? entityId : ((response as { id?: string } | undefined)?.id ?? '-'),
          after: isAuthRoute ? undefined : request.body,
          ip: request.ip ?? null,
        });
      }),
    );
  }

  private entityFromPath(path: string): string {
    // "/api/v1/reservations/:id/confirm" → "reservations"
    const segments = path.split('/').filter((s) => s && s !== 'api' && !/^v\d+$/.test(s));
    return segments[0] ?? 'unknown';
  }
}
