import { CalendarCallbackService } from '../../../../../../src/audio-ingest/adapters/inbound/telegram/calendar-callback.service.ts';

function setup(opts: { user?: Record<string, unknown> | null; track?: Record<string, unknown> | null; archive?: unknown[] } = {}) {
  const userQb: Record<string, jest.Mock> = {};
  for (const m of ['addSelect', 'where']) userQb[m] = jest.fn(() => userQb);
  userQb.getOne = jest.fn().mockResolvedValue(opts.user ?? null);
  const users = { createQueryBuilder: jest.fn(() => userQb), update: jest.fn().mockResolvedValue(undefined) };

  const trackQb: Record<string, jest.Mock> = {};
  for (const m of ['where', 'andWhere', 'orderBy', 'limit']) trackQb[m] = jest.fn(() => trackQb);
  trackQb.getMany = jest.fn().mockResolvedValue(opts.archive ?? []);
  const tracks = {
    findOneBy: jest.fn().mockResolvedValue(opts.track === undefined ? { id: 'track-1', userId: 'u1' } : opts.track),
    createQueryBuilder: jest.fn(() => trackQb),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const calendar = {
    buildAuthUrl: jest.fn().mockReturnValue('https://accounts.google.com/auth?state=s1'),
    getUpcomingEvents: jest.fn().mockResolvedValue([]),
    refreshAccessToken: jest.fn().mockResolvedValue({ accessToken: 'fresh', expiry: new Date('2027-01-01') }),
  };
  const oauthState = { generate: jest.fn().mockReturnValue('s1') };
  const telegram = {
    answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
    editMessageReplyMarkup: jest.fn().mockResolvedValue(undefined),
    sendMessage: jest.fn().mockResolvedValue(undefined),
  };
  const service = new CalendarCallbackService(users as never, tracks as never, calendar as never, oauthState as never, telegram as never);
  return { service, users, tracks, trackQb, calendar, oauthState, telegram };
}

const labels = (rows: Array<Array<{ text: string; callback_data: string }>>) => rows.map((r) => r[0].callback_data);

describe('CalendarCallbackService', () => {
  it('cal_connect sends a Google sign-in link bound to a one-time state', async () => {
    const { service, oauthState, telegram } = setup();

    await service.handle('q1', 'cal_connect:u1', 100, 9);

    expect(oauthState.generate).toHaveBeenCalledWith('u1');
    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '🔗 Connect Google Calendar via this link:\nhttps://accounts.google.com/auth?state=s1');
  });

  it('cal_events without Google shows archive recordings with calendar tags', async () => {
    const { service, trackQb, telegram } = setup({
      archive: [{ id: 'abcdef12-rest', tags: ['interview'], eventDate: null, createdAt: new Date('2026-12-01T10:00:00Z') }],
    });

    await service.handle('q1', 'cal_events:track-1', 100, 9);

    const [sql, params] = trackQb.andWhere.mock.calls.find(([s]) => String(s).startsWith('EXISTS'))!;
    expect(sql).toContain('tag ~* :pat0');
    expect(params.pat0).toBe('^call$');
    const keyboard = telegram.editMessageReplyMarkup.mock.calls[0][2];
    expect(labels(keyboard)).toEqual(['cal_db_link:track-1:abcdef12', 'cal_connect:u1', 'cal_cancel:9']);
    expect(keyboard[0][0].text).toContain('interview');
  });

  it('cal_events with an empty archive offers to connect Google', async () => {
    const { service, telegram } = setup();

    await service.handle('q1', 'cal_events:track-1', 100, 9);

    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '📂 No meeting recordings in archive yet.');
    expect(labels(telegram.editMessageReplyMarkup.mock.calls[0][2])).toEqual(['cal_connect:u1', 'cal_cancel:9']);
  });

  it('cal_events with Google lists upcoming events', async () => {
    const { service, calendar, telegram } = setup({ user: { googleAccessToken: 'at', googleTokenExpiry: new Date('2099-01-01') } });
    calendar.getUpcomingEvents.mockResolvedValue([{ id: 'evt1', title: 'Board meeting', start: new Date('2030-01-01T10:00:00'), meetLink: 'x' }]);

    await service.handle('q1', 'cal_events:track-1', 100, 9);

    expect(calendar.getUpcomingEvents).toHaveBeenCalledWith('at', 8);
    const keyboard = telegram.editMessageReplyMarkup.mock.calls[0][2];
    expect(labels(keyboard)).toEqual(['cal_link:track-1:evt1', 'cal_cancel:9']);
    expect(keyboard[0][0].text).toBe('📹 01/01 10:00 — Board meeting');
  });

  it('refreshes an expired Google token before loading events', async () => {
    const { service, calendar, users } = setup({ user: { googleAccessToken: 'old', googleRefreshToken: 'rt', googleTokenExpiry: new Date('2000-01-01') } });

    await service.handle('q1', 'cal_events:track-1', 100, 9);

    expect(calendar.refreshAccessToken).toHaveBeenCalledWith('rt');
    expect(users.update).toHaveBeenCalledWith('u1', { googleAccessToken: 'fresh', googleTokenExpiry: new Date('2027-01-01') });
    expect(calendar.getUpcomingEvents).toHaveBeenCalledWith('fresh', 8);
  });

  it('asks to reconnect when the token refresh fails', async () => {
    const { service, calendar, telegram } = setup({ user: { googleAccessToken: 'old', googleRefreshToken: 'rt', googleTokenExpiry: new Date('2000-01-01') } });
    calendar.refreshAccessToken.mockRejectedValue(new Error('invalid_grant'));

    await service.handle('q1', 'cal_events:track-1', 100, 9);

    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '⚠️ Token expired — please reconnect Google Calendar');
    expect(calendar.getUpcomingEvents).not.toHaveBeenCalled();
  });

  it('cal_events for a deleted track answers without touching the calendar', async () => {
    const { service, telegram, calendar } = setup({ track: null });

    await service.handle('q1', 'cal_events:gone', 100, 9);

    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '❓ Track not found');
    expect(calendar.getUpcomingEvents).not.toHaveBeenCalled();
  });

  it('cal_link stores the event on the track and removes the keyboard', async () => {
    const { service, tracks, calendar, telegram } = setup({ user: { googleAccessToken: 'at' } });
    calendar.getUpcomingEvents.mockResolvedValue([{ id: 'evt1', title: 'Board meeting', start: new Date() }]);

    await service.handle('q1', 'cal_link:track-1:evt1', 100, 9);

    expect(tracks.update).toHaveBeenCalledWith('track-1', { calendarEventId: 'evt1', calendarEventTitle: 'Board meeting' });
    expect(telegram.editMessageReplyMarkup).toHaveBeenCalledWith(100, 9, null);
    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '📅 Recording linked to event: <b>Board meeting</b>', 'HTML');
  });

  it('cal_cancel removes the keyboard; an unknown action is answered', async () => {
    const { service, telegram } = setup();

    await service.handle('q1', 'cal_cancel:9', 100, 9);
    await service.handle('q2', 'cal_unknown', 100, 9);

    expect(telegram.editMessageReplyMarkup).toHaveBeenCalledWith(100, 9, null);
    expect(telegram.answerCallbackQuery).toHaveBeenLastCalledWith('q2', '❓ Unknown action');
  });
});
