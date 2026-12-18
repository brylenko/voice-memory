import { DailyBriefingCron } from '../../../src/queue/daily-briefing.cron.ts';

const NOW = new Date('2026-12-18T08:00:00Z'); // 10:00 in Kyiv

function track(id: string, userId: string, eventIso: string, extra: Record<string, unknown> = {}) {
  return {
    id, userId, eventDate: new Date(eventIso), createdAt: new Date('2026-12-17T00:00:00Z'),
    tags: ['call', 'pick up the parcel today please'], summaries: { executive: 'Talk budget. Then more.' }, ...extra,
  };
}

function setup(tracks: ReturnType<typeof track>[], users: Record<string, { telegramId?: string }>) {
  const qb: Record<string, jest.Mock> = {};
  for (const m of ['where', 'andWhere', 'orderBy']) qb[m] = jest.fn(() => qb);
  qb.getMany = jest.fn(async () => tracks);
  const trackRepo = { createQueryBuilder: jest.fn(() => qb) };
  const userRepo = { findOneBy: jest.fn(async ({ id }: { id: string }) => (users[id] ? { id, ...users[id] } : null)) };
  const telegram = { sendMessage: jest.fn().mockResolvedValue(undefined) };
  const encryption = { decryptTrack: jest.fn((t) => t) };
  const cron = new DailyBriefingCron(trackRepo as never, userRepo as never, telegram as never, encryption as never);
  return { cron, telegram };
}

describe('DailyBriefingCron', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(NOW));
  afterEach(() => jest.useRealTimers());

  it('sends one reminder in Kyiv time with short tags and the first sentence', async () => {
    const { cron, telegram } = setup([track('t1', 'u1', '2026-12-18T13:00:00Z')], { u1: { telegramId: '42' } });

    await cron.run();

    expect(telegram.sendMessage).toHaveBeenCalledWith('42', '📅 <b>Reminder:</b>\n\n🕐 <b>15:00</b> — #call\nTalk budget.', 'HTML');
  });

  it('merges recordings about the same slot, keeping the newest, and lists events in time order', async () => {
    const older = track('a', 'u1', '2026-12-18T13:00:00Z', { summaries: { executive: 'Old.' } });
    const newer = track('b', 'u1', '2026-12-18T13:00:20Z', { createdAt: new Date('2026-12-18T07:00:00Z'), summaries: { executive: 'New.' } });
    const earlier = track('c', 'u1', '2026-12-18T09:00:00Z', { tags: [], summaries: { executive: 'Standup.' } });
    const { cron, telegram } = setup([older, newer, earlier], { u1: { telegramId: '42' } });

    await cron.run();

    const text = telegram.sendMessage.mock.calls[0][1];
    expect(text).toBe('📅 <b>Upcoming events:</b>\n\n🕐 <b>11:00</b>\nStandup.\n\n🕐 <b>15:00</b> — #call\nNew.');
  });

  it('does not remind twice about the same tracks', async () => {
    const { cron, telegram } = setup([track('t1', 'u1', '2026-12-18T13:00:00Z')], { u1: { telegramId: '42' } });

    await cron.run();
    await cron.run();

    expect(telegram.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('tries again next tick when Telegram fails', async () => {
    const { cron, telegram } = setup([track('t1', 'u1', '2026-12-18T13:00:00Z')], { u1: { telegramId: '42' } });
    telegram.sendMessage.mockRejectedValueOnce(new Error('429'));

    await cron.run();
    await cron.run();

    expect(telegram.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('skips users without Telegram', async () => {
    const { cron, telegram } = setup([track('t1', 'u1', '2026-12-18T13:00:00Z')], { u1: {} });

    await cron.run();

    expect(telegram.sendMessage).not.toHaveBeenCalled();
  });
});
