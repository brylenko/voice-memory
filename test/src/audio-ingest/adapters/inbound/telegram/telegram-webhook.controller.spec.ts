import { TelegramWebhookController } from '../../../../../../src/audio-ingest/adapters/inbound/telegram/telegram-webhook.controller.ts';
import { InsufficientBalanceError } from '../../../../../../src/audio-ingest/application/errors.ts';
import { RecordingType } from '../../../../../../src/ai/ports/intent-classifier.port.ts';

function setup(intent: unknown = { kind: 'recording', recordingType: RecordingType.Meeting }, newUser = false) {
  const ingest = { execute: jest.fn().mockResolvedValue({ trackId: 't1', status: 'PROCESSING' }) };
  const transcription = { transcribe: jest.fn().mockResolvedValue('hello') };
  const classifier = { classify: jest.fn().mockResolvedValue(intent) };
  const rag = { ask: jest.fn().mockResolvedValue({ answer: 'Bob agreed', sourceChunks: [{ createdAt: new Date('2026-12-10T09:30:00') }] }) };
  const telegram = {
    answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
    getFilePath: jest.fn().mockResolvedValue('voice/file_7.oga'),
    downloadFile: jest.fn().mockResolvedValue(Buffer.from('audio')),
    sendMessage: jest.fn().mockResolvedValue(undefined),
  };
  const tasks = {
    getOpenTasks: jest.fn().mockResolvedValue([{ text: 'call mom' }, { text: 'pay rent' }]),
    markDone: jest.fn().mockResolvedValue({ text: 'call mom' }),
  };
  const calendar = { handle: jest.fn().mockResolvedValue(undefined) };
  const users = {
    manager: { query: jest.fn().mockResolvedValue(newUser ? [{ id: 'new-user' }] : []) },
    findOneByOrFail: jest.fn().mockResolvedValue({ id: 'u1' }),
    findOneBy: jest.fn(async ({ telegramId }: { telegramId: string }) => (telegramId === '7' ? { id: 'u1' } : null)),
  };
  const controller = new TelegramWebhookController(
    ingest as never, transcription as never, classifier as never, rag as never,
    telegram as never, tasks as never, calendar as never, users as never,
  );
  return { ingest, transcription, rag, telegram, tasks, calendar, users, controller };
}

const voice = (extra: Record<string, unknown> = {}) => ({
  update_id: 1,
  message: { message_id: 50, chat: { id: 100 }, from: { id: 7 }, voice: { file_id: 'f1', duration: 12 }, ...extra },
});

describe('TelegramWebhookController', () => {
  it('ingests a voice note with its transcript and tells the user it is processing', async () => {
    const { ingest, transcription, telegram, controller } = setup();

    await expect(controller.handleUpdate(voice() as never)).resolves.toEqual({ ok: true });

    expect(transcription.transcribe).toHaveBeenCalledWith(Buffer.from('audio'), 'file_7.oga');
    expect(ingest.execute).toHaveBeenCalledWith({
      userId: 'u1', channel: 'telegram', audioBuffer: Buffer.from('audio'), suggestedFileName: 'file_7.oga',
      knownDurationSeconds: 12, telegramChatId: '100', telegramMessageId: 50,
      preTranscribedText: 'hello', detectedTemplate: 'meeting',
    });
    expect(telegram.sendMessage.mock.calls[0]).toEqual([100, expect.stringContaining('track t1'), undefined, 50]);
  });

  it('creates the user on their first voice note', async () => {
    const { users, ingest, controller } = setup(undefined, true);

    await controller.handleUpdate(voice() as never);

    expect(users.manager.query.mock.calls[0][1]).toEqual(['7']);
    expect(users.findOneByOrFail).not.toHaveBeenCalled();
    expect(ingest.execute.mock.calls[0][0].userId).toBe('new-user');
  });

  it('answers a search question from RAG with the source dates', async () => {
    const { rag, telegram, ingest, controller } = setup({ kind: 'search_query' });

    await controller.handleUpdate(voice() as never);

    expect(rag.ask).toHaveBeenCalledWith('u1', 'hello');
    expect(telegram.sendMessage).toHaveBeenLastCalledWith(100, '💬 Bob agreed\n\n📂 Sources: 10/12/2026 09:30');
    expect(ingest.execute).not.toHaveBeenCalled();
  });

  it('lists open tasks', async () => {
    const { telegram, controller } = setup({ kind: 'list_tasks' });

    await controller.handleUpdate(voice() as never);

    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '📋 Open tasks:\n\n1. call mom\n2. pay rent', undefined, 50);
  });

  it('says so when there are no open tasks', async () => {
    const { tasks, telegram, controller } = setup({ kind: 'list_tasks' });
    tasks.getOpenTasks.mockResolvedValue([]);

    await controller.handleUpdate(voice() as never);

    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '✅ No open tasks.', undefined, 50);
  });

  it('marks a task done, or says it was not found', async () => {
    const { tasks, telegram, controller } = setup({ kind: 'mark_task_done', taskHint: 'mom' });

    await controller.handleUpdate(voice() as never);
    expect(tasks.markDone).toHaveBeenCalledWith('u1', 'mom');
    expect(telegram.sendMessage).toHaveBeenLastCalledWith(100, '✅ Marked as done:\n~~call mom~~', undefined, 50);

    tasks.markDone.mockResolvedValue(null);
    await controller.handleUpdate(voice() as never);
    expect(telegram.sendMessage).toHaveBeenLastCalledWith(100, '❓ Task not found matching: "mom"', undefined, 50);
  });

  it('tells the user about a low balance', async () => {
    const { ingest, telegram, controller } = setup();
    ingest.execute.mockRejectedValue(new InsufficientBalanceError(1, 0));

    await controller.handleUpdate(voice() as never);

    expect(telegram.sendMessage).toHaveBeenLastCalledWith(100, expect.stringMatching(/^⚠️ Insufficient balance/));
  });

  it('reports other failures without their text and still answers Telegram 200', async () => {
    const { transcription, telegram, controller } = setup();
    transcription.transcribe.mockRejectedValue(new Error('openai 500 secret'));

    await expect(controller.handleUpdate(voice() as never)).resolves.toEqual({ ok: true });
    expect(telegram.sendMessage).toHaveBeenLastCalledWith(100, '❌ Failed to process the recording, please try again.');
  });

  it('ignores messages without audio or sender', async () => {
    const { telegram, controller } = setup();

    await controller.handleUpdate({ update_id: 2, message: { message_id: 1, chat: { id: 1 }, from: { id: 7 }, text: 'hi' } } as never);
    await controller.handleUpdate(voice({ from: undefined }) as never);

    expect(telegram.getFilePath).not.toHaveBeenCalled();
  });

  it('routes calendar buttons to the calendar handler and acknowledges other buttons', async () => {
    const { calendar, telegram, controller } = setup();
    const cq = (data: string) => ({ update_id: 3, callback_query: { id: 'q1', from: { id: 7 }, data, message: { message_id: 9, chat: { id: 100 } } } });

    await controller.handleUpdate(cq('cal_events:call') as never);
    expect(calendar.handle).toHaveBeenCalledWith('q1', 'cal_events:call', 100, 9, 'u1');
    expect(telegram.answerCallbackQuery).not.toHaveBeenCalled();

    await controller.handleUpdate(cq('tag_noop:x') as never);
    await controller.handleUpdate(cq('something') as never);
    expect(telegram.answerCallbackQuery).toHaveBeenCalledTimes(2);
  });

  it('answers Telegram 200 when a button handler fails, so the update is not redelivered forever', async () => {
    const { calendar, telegram, controller } = setup();
    calendar.handle.mockRejectedValue(new Error('db down'));

    await expect(controller.handleUpdate({
      update_id: 4, callback_query: { id: 'q1', from: { id: 7 }, data: 'cal_events:t1', message: { message_id: 9, chat: { id: 100 } } },
    } as never)).resolves.toEqual({ ok: true });

    // The callback may already be answered, so the failure goes to the chat.
    expect(telegram.sendMessage).toHaveBeenCalledWith(100, '❌ Something went wrong, please try again.');
  });

  it('does not run a calendar button for someone the bot does not know', async () => {
    const { calendar, telegram, controller } = setup();

    await controller.handleUpdate({
      update_id: 5, callback_query: { id: 'q1', from: { id: 666 }, data: 'cal_db_link:aaaa1111:bbbb2222', message: { message_id: 9, chat: { id: 100 } } },
    } as never);

    expect(calendar.handle).not.toHaveBeenCalled();
    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('q1', '❓ Track not found');
  });
});
