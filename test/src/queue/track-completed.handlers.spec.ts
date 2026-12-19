import type { Repository } from 'typeorm';
import { TrackCompletedHandlers } from '../../../src/queue/track-completed.handlers.ts';
import type { AudioTrackEntity, TrackSummaries } from '../../../src/audio-track/audio-track.entity.ts';
import type { BalanceCheckerPort } from '../../../src/billing/ports/balance-checker.port.ts';
import type { TelegramApiClient } from '../../../src/audio-ingest/adapters/inbound/telegram/telegram-api.client.ts';
import type { NotificationService } from '../../../src/notification/notification.service.ts';
import type { EncryptionService } from '../../../src/common/services/encryption.service.ts';

const TRACK_ID = 'track-1';
const SUMMARIES: TrackSummaries = {
  executive: 'exec',
  actionItems: 'actions',
  keyDecisions: 'decisions',
  detailed: 'details',
  tasks: [],
};

function makeTrack(overrides: Partial<AudioTrackEntity> = {}): AudioTrackEntity {
  return {
    id: TRACK_ID,
    userId: 'user-1',
    duration: 125,
    createdAt: new Date('2026-12-18T10:00:00Z'),
    telegramChatId: null,
    telegramMessageId: null,
    tags: ['call'],
    summaries: 'encrypted-summaries',
    fullText: 'encrypted-text',
    ...overrides,
  } as unknown as AudioTrackEntity;
}

function makeHandlers(track: AudioTrackEntity) {
  const trackRepo = {
    findOneByOrFail: jest.fn().mockResolvedValue(track),
    findOneOrFail: jest.fn().mockResolvedValue(track),
  };
  const balance = { consumeMinutes: jest.fn().mockResolvedValue(undefined) };
  const telegram = {
    sendMessage: jest.fn().mockResolvedValue(undefined),
    sendMessageWithKeyboard: jest.fn().mockResolvedValue(undefined),
  };
  const notifications = { sendPushNotification: jest.fn().mockResolvedValue(undefined) };
  // Decrypting is EncryptionService's job (tested there): here it just swaps in plain values.
  const encryption = {
    decryptTrack: jest.fn((t: AudioTrackEntity) => ({ ...t, summaries: t.summaries ? SUMMARIES : null, fullText: 'hello world' })),
  };
  const handlers = new TrackCompletedHandlers(
    trackRepo as unknown as Repository<AudioTrackEntity>,
    balance as unknown as BalanceCheckerPort,
    telegram as unknown as TelegramApiClient,
    notifications as unknown as NotificationService,
    encryption as unknown as EncryptionService,
  );
  return { handlers, balance, telegram, notifications };
}

describe('TrackCompletedHandlers.consumeMinutes', () => {
  it('charges the track duration rounded up to whole minutes', async () => {
    const { handlers, balance } = makeHandlers(makeTrack({ duration: 125 }));

    await handlers.consumeMinutes({ trackId: TRACK_ID });

    expect(balance.consumeMinutes).toHaveBeenCalledWith('user-1', 3);
  });
});

describe('TrackCompletedHandlers.notifyTrackReady', () => {
  it('sends nothing for a live track, which has no summary', async () => {
    const { handlers, notifications, telegram } = makeHandlers(makeTrack({ summaries: null }));

    await handlers.notifyTrackReady({ trackId: TRACK_ID });

    expect(notifications.sendPushNotification).not.toHaveBeenCalled();
    expect(telegram.sendMessage).not.toHaveBeenCalled();
    expect(telegram.sendMessageWithKeyboard).not.toHaveBeenCalled();
  });

  it('pushes to the app when the track did not come from Telegram', async () => {
    const { handlers, notifications, telegram } = makeHandlers(makeTrack());

    await handlers.notifyTrackReady({ trackId: TRACK_ID });

    expect(notifications.sendPushNotification).toHaveBeenCalledWith('user-1', TRACK_ID, 'Your meeting summary is ready');
    expect(telegram.sendMessage).not.toHaveBeenCalled();
  });

  it('sends the summary with calendar buttons, then the transcript, to the Telegram chat', async () => {
    const { handlers, telegram, notifications } = makeHandlers(makeTrack({ telegramChatId: 'chat-1' }));

    await handlers.notifyTrackReady({ trackId: TRACK_ID });

    expect(telegram.sendMessageWithKeyboard).toHaveBeenCalledWith(
      'chat-1',
      expect.stringContaining('<b>Executive Summary</b>\nexec'),
      [[{ text: '📅 #call', callback_data: `cal_events:${TRACK_ID}` }]],
      'HTML',
    );
    expect(telegram.sendMessage).toHaveBeenCalledWith('chat-1', '📄 Transcript\n\nhello world');
    expect(notifications.sendPushNotification).not.toHaveBeenCalled();
  });

  it('replies to the original message when there are no calendar tags', async () => {
    const { handlers, telegram } = makeHandlers(makeTrack({ telegramChatId: 'chat-1', telegramMessageId: 42, tags: ['idea'] }));

    await handlers.notifyTrackReady({ trackId: TRACK_ID });

    expect(telegram.sendMessage).toHaveBeenNthCalledWith(1, 'chat-1', expect.stringContaining('#idea'), 'HTML', 42);
  });

  it('falls back to plain text when the HTML summary is rejected', async () => {
    const { handlers, telegram } = makeHandlers(makeTrack({ telegramChatId: 'chat-1' }));
    telegram.sendMessageWithKeyboard.mockRejectedValueOnce(new Error("can't parse entities"));

    await handlers.notifyTrackReady({ trackId: TRACK_ID });

    expect(telegram.sendMessage).toHaveBeenNthCalledWith(1, 'chat-1', expect.stringContaining('📋 Executive Summary\nexec'));
  });

  it('fails when the summary cannot be sent at all, so the outbox retries the delivery', async () => {
    const { handlers, telegram } = makeHandlers(makeTrack({ telegramChatId: 'chat-1' }));
    telegram.sendMessageWithKeyboard.mockRejectedValueOnce(new Error('HTML rejected'));
    telegram.sendMessage.mockRejectedValueOnce(new Error('Telegram down'));

    await expect(handlers.notifyTrackReady({ trackId: TRACK_ID })).rejects.toThrow('Telegram down');
  });

  it('does not fail when only the transcript message is lost', async () => {
    const { handlers, telegram } = makeHandlers(makeTrack({ telegramChatId: 'chat-1' }));
    telegram.sendMessage.mockRejectedValueOnce(new Error('message is too long'));

    await expect(handlers.notifyTrackReady({ trackId: TRACK_ID })).resolves.toBeUndefined();
  });
});
