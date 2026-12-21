import { Module } from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard';
import { ActivityController, DailyUseController } from './activity.controller';
import { ImportService } from './import.service';
import { RecurringService } from './recurring.service';
import { ActivityService } from './activity.service';

@Module({
  controllers: [ActivityController, DailyUseController],
  providers: [ActivityService, RecurringService, ImportService, SessionGuard],
  exports: [ActivityService],
})
export class ActivityModule {}
