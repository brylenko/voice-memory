import { CalendarCallbackService } from '../../../../../../src/audio-ingest/adapters/inbound/telegram/calendar-callback.service.ts';

function setup(opts: {
  user?: Record<string, unknown> | null; track?: Record<string, unknown> | null; archive?: unknown[];
  byPrefix?: Record<string, Record<string, unknown>>;
} = {}) {
  const userQb: Record<string, jest.Mock> = {};
  for (const m of ['addSelect', 'where']) userQb[m] = jest.fn(() => userQb);
  userQb.getOne = jest.fn().mockResolvedValue(opts.user ? { id: 'u1', ...opts.user } : null);
  const users = { createQueryBuilder: jest.fn(() => userQb), update: jest.fn().mockResolvedValue(undefined) };

  const trackQb: Record<string, jest.Mock> = {};
  for (const m of ['where', 'andWhere', 'orderBy', 'limit']) trackQb[m] = jest.fn(() => trackQb);
  trackQb.getMany = jest.fn().mockResolvedValue(opts.archive ?? []);
  trackQb.getOne = jest.fn(async () => {
    const [, params] = trackQb.where.mock.calls.at(-1)!;
    const row = opts.byPrefix?.[String(params.p).replace('%', '')];
    const owner = trackQb.andWhere.mock.calls.at(-1)?.[1]?.userId;
    return row && (row.userId ?? 'u1') === owner ? row : null;
  });
  const tracks = {
    findOneBy: jest.fn(async (where: { id: string; userId: string }) => {
      const track = opts.track === undefined ? { id: 'track-1', userId: 'u1' } : opts.track;
      return track && track.id === where.id && track.userId === where.userId ? track : null;
    }),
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
  // Stored summaries are ciphertext; the fake cipher is a 'enc:' prefix on JSON.
  const encryption = {
    decryptTrack: jest.fn((t: { summaries?: unknown }) => {
      if (typeof t.summaries === 'string') t.summaries = JSON.parse(t.summaries.slice('enc:'.length));
      return t;
    }),
  };
  const service = new CalendarCallbackService(users as never, tracks as never, calendar as never, oauthState as never, telegram as never, encryption as never);
  return { service, users, tracks, trackQb, calendar, oauthState, telegram };
}

const labels = (rows: Array<Array<{ text: string; callback_data: string }>>) => rows.map((r) => r[0].callback_data);

describe('CalendarCallbackService', () => {
  it('cal_connect sends a Google sign-in link bound to a one-time state', async () => {
    const { service, oauthState, telegram } = setup();

    await service.handle('q1', 'cal_connect', 100, 9, 'u1');

    expect(oauthState.generate).toHaveBeenCalledWith('u1');
    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '🔗 Connect Google Calendar via this link:\nhttps://accounts.google.com/auth?state=s1');
  });

  it('cal_events without Google shows archive recordings with calendar tags', async () => {
    const { service, trackQb, telegram } = setup({
      archive: [{ id: 'abcdef12-rest', tags: ['interview'], eventDate: null, createdAt: new Date('2026-12-01T10:00:00Z') }],
    });

    await service.handle('q1', 'cal_events:track-1', 100, 9, 'u1');

    const [sql, params] = trackQb.andWhere.mock.calls.find(([s]) => String(s).startsWith('EXISTS'))!;
    expect(sql).toContain('tag ~* :pat0');
    expect(params.pat0).toBe('^call$');
    const keyboard = telegram.editMessageReplyMarkup.mock.calls[0][2];
    expect(labels(keyboard)).toEqual(['cal_db_link:track-1:abcdef12', 'cal_connect', 'cal_cancel:9']);
    expect(keyboard[0][0].text).toContain('interview');
  });

  it('cal_events with an empty archive offers to connect Google', async () => {
    const { service, telegram } = setup();

    await service.handle('q1', 'cal_events:track-1', 100, 9, 'u1');

    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '📂 No meeting recordings in archive yet.');
    expect(labels(telegram.editMessageReplyMarkup.mock.calls[0][2])).toEqual(['cal_connect', 'cal_cancel:9']);
  });

  it('cal_events with Google lists upcoming events', async () => {
    const { service, calendar, telegram } = setup({ user: { googleAccessToken: 'at', googleTokenExpiry: new Date('2099-01-01') } });
    calendar.getUpcomingEvents.mockResolvedValue([{ id: 'evt1', title: 'Board meeting', start: new Date('2030-01-01T10:00:00'), meetLink: 'x' }]);

    await service.handle('q1', 'cal_events:track-1', 100, 9, 'u1');

    expect(calendar.getUpcomingEvents).toHaveBeenCalledWith('at', 8);
    const keyboard = telegram.editMessageReplyMarkup.mock.calls[0][2];
    expect(labels(keyboard)).toEqual(['cal_link:track-1:evt1', 'cal_cancel:9']);
    expect(keyboard[0][0].text).toBe('📹 01/01 10:00 — Board meeting');
  });

  it('refreshes an expired Google token before loading events', async () => {
    const { service, calendar, users } = setup({ user: { googleAccessToken: 'old', googleRefreshToken: 'rt', googleTokenExpiry: new Date('2000-01-01') } });

    await service.handle('q1', 'cal_events:track-1', 100, 9, 'u1');

    expect(calendar.refreshAccessToken).toHaveBeenCalledWith('rt');
    expect(users.update).toHaveBeenCalledWith('u1', { googleAccessToken: 'fresh', googleTokenExpiry: new Date('2027-01-01') });
    expect(calendar.getUpcomingEvents).toHaveBeenCalledWith('fresh', 8);
  });

  it('asks to reconnect when the token refresh fails', async () => {
    const { service, calendar, telegram } = setup({ user: { googleAccessToken: 'old', googleRefreshToken: 'rt', googleTokenExpiry: new Date('2000-01-01') } });
    calendar.refreshAccessToken.mockRejectedValue(new Error('invalid_grant'));

    await service.handle('q1', 'cal_events:track-1', 100, 9, 'u1');

    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '⚠️ Token expired — please reconnect Google Calendar');
    expect(calendar.getUpcomingEvents).not.toHaveBeenCalled();
  });

  it('cal_events for a deleted track answers without touching the calendar', async () => {
    const { service, telegram, calendar } = setup({ track: null });

    await service.handle('q1', 'cal_events:gone', 100, 9, 'u1');

    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '❓ Track not found');
    expect(calendar.getUpcomingEvents).not.toHaveBeenCalled();
  });

  it('cal_link stores the event on the track and removes the keyboard', async () => {
    const { service, tracks, calendar, telegram } = setup({ user: { googleAccessToken: 'at' } });
    calendar.getUpcomingEvents.mockResolvedValue([{ id: 'evt1', title: 'Board meeting', start: new Date() }]);

    await service.handle('q1', 'cal_link:track-1:evt1', 100, 9, 'u1');

    expect(tracks.update).toHaveBeenCalledWith('track-1', { calendarEventId: 'evt1', calendarEventTitle: 'Board meeting' });
    expect(telegram.editMessageReplyMarkup).toHaveBeenCalledWith(100, 9, null);
    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '📅 Recording linked to event: <b>Board meeting</b>', 'HTML');
  });

  it('cal_cancel removes the keyboard; an unknown action is answered', async () => {
    const { service, telegram } = setup();

    await service.handle('q1', 'cal_cancel:9', 100, 9, 'u1');
    await service.handle('q2', 'cal_unknown', 100, 9, 'u1');

    expect(telegram.editMessageReplyMarkup).toHaveBeenCalledWith(100, 9, null);
    expect(telegram.answerCallbackQuery).toHaveBeenLastCalledWith('q2', '❓ Unknown action');
  });

  it('cal_db_link finds both of the caller\'s tracks by short id and keeps the summary out of the stored label', async () => {
    const { service, tracks, trackQb, telegram } = setup({
      byPrefix: {
        'aaaa1111': { id: 'aaaa1111-0000-0000-0000-000000000000' },
        'bbbb2222': { id: 'bbbb2222-0000-0000-0000-000000000000', summaries: 'enc:{"executive":"Interview with Anna about the backend role."}', createdAt: new Date('2026-12-01T10:00:00Z') },
      },
    });

    await service.handle('q1', 'cal_db_link:aaaa1111:bbbb2222', 100, 9, 'u1');

    // A uuid column has no LIKE operator; Postgres needs the text cast.
    expect(trackQb.where).toHaveBeenCalledWith('t.id::text LIKE :p', { p: 'aaaa1111%' });
    expect(trackQb.andWhere).toHaveBeenCalledWith('t."userId" = :userId', { userId: 'u1' });
    expect(tracks.update).toHaveBeenCalledWith('aaaa1111-0000-0000-0000-000000000000', {
      calendarEventId: 'bbbb2222-0000-0000-0000-000000000000',
      // calendarEventTitle is a plain column: the encrypted summary must not land there
      calendarEventTitle: 'Recording of 01/12/2026',
    });
    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '📂 Recording linked to: Interview with Anna about the backend role.');
  });

  it('cal_db_link answers when a short id matches nothing', async () => {
    const { service, tracks, telegram } = setup({ byPrefix: {} });

    await service.handle('q1', 'cal_db_link:aaaa1111:bbbb2222', 100, 9, 'u1');

    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '❓ Track not found');
    expect(tracks.update).not.toHaveBeenCalled();
  });

  it('cal_link resolves a Google event id cut to 16 chars back to the full event', async () => {
    const fullId = 'a1b2c3d4e5f6g7h8_20301010T100000Z';
    const { service, tracks, calendar, telegram } = setup({ user: { googleAccessToken: 'at', googleTokenExpiry: new Date('2099-01-01') } });
    calendar.getUpcomingEvents.mockResolvedValue([{ id: fullId, title: 'Weekly sync', start: new Date('2030-10-10T10:00:00') }]);

    await service.handle('q1', 'cal_events:track-1', 100, 9, 'u1');
    const callback = telegram.editMessageReplyMarkup.mock.calls[0][2][0][0].callback_data;
    expect(Buffer.byteLength(callback)).toBeLessThanOrEqual(64); // Telegram's callback_data limit

    await service.handle('q2', callback, 100, 9, 'u1');

    expect(tracks.update).toHaveBeenCalledWith('track-1', { calendarEventId: fullId, calendarEventTitle: 'Weekly sync' });
  });

  it('cal_db_link never reaches another user\'s track', async () => {
    const { service, tracks, telegram } = setup({
      byPrefix: {
        'aaaa1111': { id: 'aaaa1111-0000-0000-0000-000000000000' },
        'bbbb2222': { id: 'bbbb2222-0000-0000-0000-000000000000', userId: 'victim', summaries: 'enc:{"executive":"VICTIM SECRET"}', createdAt: new Date() },
      },
    });

    await service.handle('q1', 'cal_db_link:aaaa1111:bbbb2222', 100, 9, 'u1');

    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '❓ Track not found');
    expect(tracks.update).not.toHaveBeenCalled();
    expect(telegram.sendMessage).not.toHaveBeenCalled();
  });

  it('cal_db_link rejects a forged short id such as a LIKE wildcard', async () => {
    const { service, trackQb, telegram } = setup();

    await service.handle('q1', 'cal_db_link:%:%', 100, 9, 'u1');

    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '❓ Track not found');
    expect(trackQb.getOne).not.toHaveBeenCalled();
  });

  it('cal_events and cal_link refuse a track that belongs to someone else', async () => {
    const { service, tracks, calendar, telegram } = setup({ track: { id: 'track-1', userId: 'victim' }, user: { googleAccessToken: 'at' } });

    await service.handle('q1', 'cal_events:track-1', 100, 9, 'u1');
    await service.handle('q2', 'cal_link:track-1:evt1', 100, 9, 'u1');

    expect(telegram.answerCallbackQuery.mock.calls).toEqual([['q1', '❓ Track not found'], ['q2', '❓ Track not found']]);
    expect(calendar.getUpcomingEvents).not.toHaveBeenCalled();
    expect(tracks.update).not.toHaveBeenCalled();
  });

  it('cal_connect starts the sign-in for the caller, not for the id in the button', async () => {
    const { service, oauthState } = setup();

    await service.handle('q1', 'cal_connect:victim', 100, 9, 'u1');

    expect(oauthState.generate).toHaveBeenCalledWith('u1');
  });

  it('cal_link does not store a cut id when the event is gone, and asks to pick again', async () => {
    const { service, tracks, calendar, telegram } = setup({ user: { googleAccessToken: 'at' } });
    calendar.getUpcomingEvents.mockResolvedValue([]);

    await service.handle('q1', 'cal_link:track-1:a1b2c3d4e5f6g7h8', 100, 9, 'u1');

    expect(tracks.update).not.toHaveBeenCalled();
    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '❓ Event not found — please pick again');
  });

  it('cal_link refreshes an expired token and lets a Calendar failure surface', async () => {
    const { service, calendar, tracks } = setup({ user: { googleAccessToken: 'old', googleRefreshToken: 'rt', googleTokenExpiry: new Date('2000-01-01') } });
    calendar.getUpcomingEvents.mockRejectedValue(new Error('Calendar 503'));

    await expect(service.handle('q1', 'cal_link:track-1:evt1', 100, 9, 'u1')).rejects.toThrow('Calendar 503');

    expect(calendar.getUpcomingEvents).toHaveBeenCalledWith('fresh', 8);
    expect(tracks.update).not.toHaveBeenCalled();
  });

  it('cal_link escapes the event title in the HTML message', async () => {
    const { service, calendar, telegram } = setup({ user: { googleAccessToken: 'at' } });
    calendar.getUpcomingEvents.mockResolvedValue([{ id: 'evt1', title: 'R&D <review>', start: new Date() }]);

    await service.handle('q1', 'cal_link:track-1:evt1', 100, 9, 'u1');

    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '📅 Recording linked to event: <b>R&amp;D &lt;review&gt;</b>', 'HTML');
  });
});
