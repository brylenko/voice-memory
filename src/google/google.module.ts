import { Module } from '@nestjs/common';
import { GoogleCalendarService } from './google-calendar.service.ts';
import { GoogleOAuthController } from './google-oauth.controller.ts';
import { OAuthStateStore } from './oauth-state.store.ts';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from '../user/user.entity.ts';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity])],
  controllers: [GoogleOAuthController],
  providers: [GoogleCalendarService, OAuthStateStore],
  exports: [GoogleCalendarService, OAuthStateStore],
})
export class GoogleModule {}
