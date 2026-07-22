import { Module } from '@nestjs/common';
import { DonorsModule } from '../donors/donors.module';
import { DonationsController } from './donations.controller';
import { DonationsService } from './donations.service';

@Module({
  imports: [DonorsModule],
  controllers: [DonationsController],
  providers: [DonationsService],
})
export class DonationsModule {}
