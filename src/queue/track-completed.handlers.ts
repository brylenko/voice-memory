import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { OnOutboxMessage } from '@nestjs/outbox';
import type { Repository } from 'typeorm';
import { AudioTrackEntity, type TrackSummaries } from '../audio-track/audio-track.entity.js';
import { BALANCE_CHECKER_PORT, type BalanceCheckerPort } from '../billing/ports/balance-checker.port.js';
import { TelegramApiClient } from '../audio-ingest/adapters/inbound/telegram/telegram-api.client.js';
import { NotificationService } from '../notification/notification.service.js';
import { EncryptionService } from '../common/services/encryption.service.js';

/**
 * Written by AudioProcessorProcessor in the transaction that marks the track
 * COMPLETED, so these side effects can't be lost to a crash after the commit.
 * Only the id travels: the track's text stays encrypted in audio_tracks.
 */
export const TRACK_COMPLETED_TOPIC = 'track.completed';
export interface TrackCompletedPayload {
  trackId: string;
}

/**
 * Each handler is its own outbox consumer, retried on its own: a Telegram
 * outage doesn't charge the minutes twice. Delivery is at-least-once — a crash
 * between the effect and the inbox record repeats the effect.
 */
@Injectable()
export class TrackCompletedHandlers {
  private readonly logger = new Logger(TrackCompletedHandlers.name);

  constructor(
    @InjectRepository(AudioTrackEntity)
    private readonly trackRepo: Repository<AudioTrackEntity>,
    @Inject(BALANCE_CHECKER_PORT) private readonly balance: BalanceCheckerPort,
    private readonly telegram: TelegramApiClient,
    private readonly notifications: NotificationService,
    private readonly encryption: EncryptionService,
  ) {}

  @OnOutboxMessage(TRACK_COMPLETED_TOPIC, { consumer: 'billing.consume-minutes' })
  async consumeMinutes({ trackId }: TrackCompletedPayload): Promise<void> {
    const track = await this.trackRepo.findOneByOrFail({ id: trackId });
    const consumedMinutes = Math.ceil(track.duration / 60);
    await this.balance.consumeMinutes(track.userId, consumedMinutes);
    this.logger.log(`[${trackId}] consumed ${consumedMinutes} min for user ${track.userId}`);
  }

  @OnOutboxMessage(TRACK_COMPLETED_TOPIC, { consumer: 'notify.track-ready' })
  async notify({ trackId }: TrackCompletedPayload): Promise<void> {
    const track = this.encryption.decryptTrack(await this.trackRepo.findOneByOrFail({ id: trackId }));
    const summaries = track.summaries as TrackSummaries;
    const { tags } = track;

    if (!track.telegramChatId) {
      await this.notifications.sendPushNotification(track.userId, trackId, 'Your meeting summary is ready');
      return;
    }

    this.logger.log(`[${trackId}] sending results to telegram chat ${track.telegramChatId}`);
    const summaryText = formatSummaries(summaries, tags, track);
    const calendarButtons = buildCalendarKeyboard(tags, trackId);
    try {
      if (calendarButtons.length > 0) {
        await this.telegram.sendMessageWithKeyboard(track.telegramChatId, summaryText, calendarButtons, 'HTML');
      } else {
        await this.telegram.sendMessage(track.telegramChatId, summaryText, 'HTML', track.telegramMessageId ?? undefined);
      }
    } catch (sendErr) {
      this.logger.error(`[${trackId}] HTML send failed (${(sendErr as Error).message}), retrying as plain text`);
      await this.telegram.sendMessage(track.telegramChatId, formatSummariesPlain(summaries, tags, track));
    }
    try {
      await this.telegram.sendMessage(
        track.telegramChatId,
        `📄 Transcript\n\n${track.fullText}`,
      );
    } catch (sendErr) {
      this.logger.error(`[${trackId}] transcript send failed: ${(sendErr as Error).message}`);
    }
  }
}

function htmlEscape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}


function formatSummariesPlain(s: TrackSummaries, tags: string[], track: AudioTrackEntity): string {
  const date = track.createdAt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = track.createdAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const tagsLine = tags.length > 0 ? `\n\n🏷 ${tags.map((t) => `#${t}`).join(' ')}` : '';
  return [
    `🎙 Recording ${date} at ${time}`,
    `📋 Executive Summary\n${s.executive}`,
    `✅ Action Items\n${s.actionItems}`,
    `🔑 Key Decisions\n${s.keyDecisions}`,
    `📝 Detailed Summary\n${s.detailed}${tagsLine}`,
  ].join('\n\n─────────────────\n\n');
}

function formatSummaries(s: TrackSummaries, tags: string[], track: AudioTrackEntity): string {
  const sep = '─────────────────';

  const date = track.createdAt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = track.createdAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const durationMin = Math.floor(track.duration / 60);
  const durationSec = track.duration % 60;
  const durationStr = durationMin > 0 ? `${durationMin}m ${durationSec}s` : `${durationSec}s`;

  const e = htmlEscape;
  const tagsLine = tags.length > 0 ? `\n\n🏷 ${tags.map((t) => `#${e(t)}`).join(' ')}` : '';
  const parts = [
    `🎙 <b>Recording ${e(date)} at ${e(time)}</b> (${e(durationStr)})`,
    `📋 <b>Executive Summary</b>\n${e(s.executive)}`,
    `✅ <b>Action Items</b>\n${e(s.actionItems)}`,
    `🔑 <b>Key Decisions</b>\n${e(s.keyDecisions)}`,
    `📝 <b>Detailed Summary</b>\n${e(s.detailed)}${tagsLine}`,
  ];
  return parts.join(`\n\n${sep}\n\n`);
}

// Tags that imply a scheduled call/meeting — clicking them shows archive records of that type.
// AI is instructed to always use English for calendar-type tags.
const CALENDAR_TAG_PATTERNS = [
  /^call$/i, /meeting/i, /interview/i, /sync/i, /zoom/i, /webinar/i, /conference/i, /lesson/i,
];

function isCalendarTag(tag: string): boolean {
  return CALENDAR_TAG_PATTERNS.some((re) => re.test(tag));
}

// Returns inline keyboard rows for calendar-type tags only.
// Each button: click → show archive records of that type from CalendarCallbackService.
// cal_events:<trackId(36)> = 47 bytes — within Telegram's 64-byte limit ✓
function buildCalendarKeyboard(
  tags: string[],
  trackId: string,
): Array<Array<{ text: string; callback_data: string }>> {
  return tags
    .filter(isCalendarTag)
    .map((tag) => [{ text: `📅 #${tag}`, callback_data: `cal_events:${trackId}` }]);
}
