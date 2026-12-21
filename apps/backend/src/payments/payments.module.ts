import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module';
import { SessionGuard } from '../auth/session.guard';
import { CashfreeClient } from './cashfree.client';
import { CashfreePayoutsClient } from './cashfree.payouts';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { ReconciliationController } from './reconciliation.controller';
import { ReconciliationService } from './reconciliation.service';
import { SubscriptionService } from './subscriptions.service';
import { WalletService } from './wallet.service';

@Module({
  imports: [ActivityModule],
  controllers: [PaymentsController, ReconciliationController],
  providers: [
    PaymentsService,
    ReconciliationService,
    WalletService,
    SubscriptionService,
    CashfreeClient,
    CashfreePayoutsClient,
    SessionGuard,
  ],
  exports: [PaymentsService, WalletService, SubscriptionService],
})
export class PaymentsModule {}
