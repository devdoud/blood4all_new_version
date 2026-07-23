import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { SolicitationModule } from '../solicitation/solicitation.module';
import { StockModule } from '../stock/stock.module';
import { TensionAlertResolveService } from './jobs/tension-alert-resolve.service';
import { TensionAlertTriggerService } from './jobs/tension-alert-trigger.service';
import { TensionAlertsController } from './tension-alerts.controller';
import { TensionAlertsScheduler } from './tension-alerts.scheduler';
import { TensionAlertsService } from './tension-alerts.service';

@Module({
  imports: [StockModule, SolicitationModule, AppointmentsModule],
  controllers: [TensionAlertsController],
  providers: [
    TensionAlertsService,
    TensionAlertTriggerService,
    TensionAlertResolveService,
    TensionAlertsScheduler,
  ],
  exports: [TensionAlertsService],
})
export class TensionAlertsModule {}
