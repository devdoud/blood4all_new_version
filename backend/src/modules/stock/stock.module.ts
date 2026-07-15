import { Module } from '@nestjs/common';
import { AvailabilityService } from './availability.service';
import { LotExpiryService } from './jobs/lot-expiry.service';
import { ThresholdCheckService } from './jobs/threshold-check.service';
import { StockController } from './stock.controller';
import { StockScheduler } from './stock.scheduler';
import { StockService } from './stock.service';
import { ThresholdsService } from './thresholds.service';

@Module({
  controllers: [StockController],
  providers: [
    StockService,
    AvailabilityService,
    ThresholdsService,
    LotExpiryService,
    ThresholdCheckService,
    StockScheduler,
  ],
  exports: [AvailabilityService, LotExpiryService, ThresholdCheckService],
})
export class StockModule {}
