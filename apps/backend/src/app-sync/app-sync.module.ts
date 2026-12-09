import { Module } from '@nestjs/common';
import { DeviceGuard } from './device.guard';
import { AppSyncController } from './app-sync.controller';
import { AppSyncService } from './app-sync.service';

@Module({
  controllers: [AppSyncController],
  providers: [AppSyncService, DeviceGuard],
  exports: [AppSyncService],
})
export class AppSyncModule {}
