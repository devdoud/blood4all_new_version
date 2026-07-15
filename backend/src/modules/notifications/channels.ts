import { Injectable, Logger } from '@nestjs/common';

/**
 * Canaux de notification (plan T-502). Le canal in-app est toujours persisté ;
 * push et SMS sont des abstractions remplaçables :
 * - PushChannel : implémentation FCM branchée au lot M5 (elle exige les jetons
 *   d'appareil que seule l'application mobile fournit) ;
 * - SmsChannel : fournisseur réel branché en staging (EF-M6-02), mock en dev.
 * Les implémentations de dev journalisent sans jamais faire échouer l'appelant.
 */

export abstract class PushChannel {
  /** @returns true si la remise a réussi (false déclenche le repli SMS pour les types critiques). */
  abstract send(userId: string, title: string, body: string): Promise<boolean>;
}

export abstract class SmsChannel {
  abstract send(phone: string, message: string): Promise<boolean>;
}

@Injectable()
export class LoggerPushChannel extends PushChannel {
  private readonly logger = new Logger('PushChannel');

  send(userId: string, title: string): Promise<boolean> {
    this.logger.debug(`[DEV] push → user=${userId} « ${title} » (FCM branché au lot M5)`);
    return Promise.resolve(false); // pas de vrai push : force le repli SMS des types critiques
  }
}

@Injectable()
export class LoggerSmsChannel extends SmsChannel {
  private readonly logger = new Logger('SmsChannel');

  send(phone: string, message: string): Promise<boolean> {
    this.logger.log(`[DEV] SMS → ${phone}: ${message.slice(0, 80)}`);
    return Promise.resolve(true);
  }
}
