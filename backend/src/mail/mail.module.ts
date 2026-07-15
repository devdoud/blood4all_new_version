import { Global, Module } from '@nestjs/common';
import { LoggerMailService, MailService } from './mail.service';

@Global()
@Module({
  providers: [{ provide: MailService, useClass: LoggerMailService }],
  exports: [MailService],
})
export class MailModule {}
