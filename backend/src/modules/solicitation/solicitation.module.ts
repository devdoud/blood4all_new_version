import { Module } from '@nestjs/common';
import { PendingSolicitationDispatchService } from './pending-solicitation-dispatch.service';
import { SolicitationScheduler } from './solicitation.scheduler';
import { SolicitationService } from './solicitation.service';

@Module({
  providers: [SolicitationService, PendingSolicitationDispatchService, SolicitationScheduler],
  exports: [SolicitationService, PendingSolicitationDispatchService],
})
export class SolicitationModule {}
