import { Module } from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard';
import { CashfreeClient } from './cashfree.client';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, CashfreeClient, SessionGuard],
  exports: [PaymentsService],
})
export class PaymentsModule {}
