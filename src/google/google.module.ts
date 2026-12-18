import { Module } from '@nestjs/common';
import { GoogleCalendarService } from './google-calendar.service.js';
import { GoogleOAuthController } from './google-oauth.controller.js';
import { OAuthStateStore } from './oauth-state.store.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from '../user/user.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity])],
  controllers: [GoogleOAuthController],
  providers: [GoogleCalendarService, OAuthStateStore],
  exports: [GoogleCalendarService, OAuthStateStore],
})
export class GoogleModule {}
