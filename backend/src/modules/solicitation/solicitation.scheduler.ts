import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PendingSolicitationDispatchService } from './pending-solicitation-dispatch.service';

/** Purge fréquente : la granularité des heures de silence (7h) tolère un léger retard. */
@Injectable()
export class SolicitationScheduler {
  constructor(private readonly dispatch: PendingSolicitationDispatchService) {}

  @Cron('*/15 * * * *')
  async flush(): Promise<void> {
    await this.dispatch.run();
  }
}
