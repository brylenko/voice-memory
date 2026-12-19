import { TasksService } from '../../../../../../src/audio-ingest/adapters/inbound/telegram/tasks.service.ts';

function setup(tracks: Array<{ id: string; summaries: unknown }>, reply = '1') {
  const set = jest.fn();
  const qb: Record<string, jest.Mock> = {};
  for (const m of ['where', 'andWhere', 'select', 'orderBy', 'update']) qb[m] = jest.fn(() => qb);
  qb.getMany = jest.fn().mockResolvedValue(tracks);
  qb.set = jest.fn((v) => { set(v); return qb; });
  qb.execute = jest.fn().mockResolvedValue(undefined);
  const repo = { createQueryBuilder: jest.fn(() => qb) };
  const chat = { complete: jest.fn().mockResolvedValue(reply) };
  const encryption = { decryptTrack: jest.fn((t) => t), encryptJson: jest.fn((v) => `enc:${JSON.stringify(v)}`) };
  return { set, chat, qb, service: new TasksService(repo as never, chat as never, encryption as never) };
}

const tracks = () => [
  { id: 't1', summaries: { tasks: [{ text: 'buy milk', done: true }, { text: 'call mom', done: false }] } },
  { id: 't2', summaries: { tasks: [{ text: 'send invoice', done: false }] } },
  { id: 't3', summaries: {} },
];

describe('TasksService', () => {
  it('lists open tasks across tracks', async () => {
    const { service } = setup(tracks());

    await expect(service.getOpenTasks('u1')).resolves.toEqual([
      { text: 'call mom', done: false },
      { text: 'send invoice', done: false },
    ]);
  });

  it('marks the task the model picks as done and writes the track back encrypted', async () => {
    const { set, chat, qb, service } = setup(tracks(), ' 2 ');

    await expect(service.markDone('u1', 'sent the invoice')).resolves.toEqual({ text: 'send invoice', done: false });

    expect(chat.complete.mock.calls[0][0][1].content).toContain('1. call mom\n2. send invoice');
    expect(set).toHaveBeenCalledWith({ summaries: `enc:${JSON.stringify({ tasks: [{ text: 'send invoice', done: true }] })}` });
    expect(qb.where).toHaveBeenLastCalledWith('id = :id', { id: 't2' });
  });

  it.each(['0', '3', 'none'])('changes nothing when the model answers %j', async (reply) => {
    const { set, service } = setup(tracks(), reply);

    await expect(service.markDone('u1', 'x')).resolves.toBeNull();
    expect(set).not.toHaveBeenCalled();
  });

  it('does not ask the model when nothing is open', async () => {
    const { chat, service } = setup([{ id: 't1', summaries: { tasks: [{ text: 'a', done: true }] } }]);

    await expect(service.markDone('u1', 'a')).resolves.toBeNull();
    expect(chat.complete).not.toHaveBeenCalled();
  });
});
