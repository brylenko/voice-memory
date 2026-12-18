import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AudioTrackEntity } from '../audio-track/audio-track.entity.ts';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.ts';
import { UserModule } from '../user/user.module.ts';
import { StreamingGateway } from './streaming.gateway.ts';
import { WsHmacAuthService } from './ws-hmac-auth.service.ts';
import { LiveTrackService } from './live-track.service.ts';

@Module({
  imports: [UserModule, TypeOrmModule.forFeature([AudioTrackEntity])],
  providers: [StreamingGateway, AudioChunkRepository, WsHmacAuthService, LiveTrackService],
  exports: [WsHmacAuthService, LiveTrackService],
})
export class StreamingModule {}
