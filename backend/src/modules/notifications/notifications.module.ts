import { Global, Module } from '@nestjs/common';
import { LoggerPushChannel, LoggerSmsChannel, PushChannel, SmsChannel } from './channels';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    { provide: PushChannel, useClass: LoggerPushChannel }, // FCM réel au lot M5 (jetons d'appareil)
    { provide: SmsChannel, useClass: LoggerSmsChannel }, // fournisseur réel en staging
  ],
  // SmsChannel exporté : nécessaire aux flux qui n'ont pas de userId (donneur SMS
  // léger, invitation de conversion EF-M14-01) et ne peuvent donc pas passer par
  // NotificationsService.notifyUser.
  exports: [NotificationsService, SmsChannel],
})
export class NotificationsModule {}
