import { Injectable, Logger } from '@nestjs/common';

/**
 * Abstraction d'envoi d'emails. Implémentation réelle (SMTP/Mailpit) au lot B5
 * avec le NotificationService ; en attendant, les messages partent dans les logs
 * (jamais en production : le démarrage prod exigera une implémentation réelle).
 */
@Injectable()
export abstract class MailService {
  abstract sendPasswordResetCode(email: string, code: string): Promise<void>;
}

@Injectable()
export class LoggerMailService extends MailService {
  private readonly logger = new Logger(LoggerMailService.name);

  sendPasswordResetCode(email: string, code: string): Promise<void> {
    // Le code n'est PAS journalisé en entier (règle : pas de secret dans les logs).
    this.logger.log(
      `[DEV] Code de réinitialisation envoyé à ${email} (code: ${code.slice(0, 2)}****)`,
    );
    // En développement, le code complet est visible uniquement en niveau debug.
    this.logger.debug(`[DEV-ONLY] Code complet pour ${email}: ${code}`);
    return Promise.resolve();
  }
}
