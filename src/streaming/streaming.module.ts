import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AudioTrackEntity } from '../audio-track/audio-track.entity.js';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.js';
import { UserModule } from '../user/user.module.js';
import { StreamingGateway } from './streaming.gateway.js';
import { WsHmacAuthService } from './ws-hmac-auth.service.js';
import { LiveTrackService } from './live-track.service.js';

@Module({
  imports: [UserModule, TypeOrmModule.forFeature([AudioTrackEntity])],
  providers: [StreamingGateway, AudioChunkRepository, WsHmacAuthService, LiveTrackService],
  exports: [WsHmacAuthService, LiveTrackService],
})
export class StreamingModule {}
