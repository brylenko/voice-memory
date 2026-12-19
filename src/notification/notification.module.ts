import { Module } from '@nestjs/common';
import { NotificationService } from './notification.service.ts';

@Module({
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationModule {}
