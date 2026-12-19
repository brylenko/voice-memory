import { InternalServerErrorException } from '@nestjs/common';
import { RagService } from '../../../src/rag/rag.service.ts';

const chunk = { trackId: 't1', text: 'Bob agreed', distance: 0.2, createdAt: new Date('2026-12-10T09:30:00Z') };

function setup(windowReply: string) {
  const chat = { complete: jest.fn().mockResolvedValueOnce(windowReply).mockResolvedValueOnce('He agreed on 10/12.') };
  const embedding = { embed: jest.fn().mockResolvedValue([[0.5]]) };
  const chunks = { searchTopK: jest.fn().mockResolvedValue([chunk]) };
  return { chat, embedding, chunks, service: new RagService(chat as never, embedding as never, chunks as never) };
}

const window = JSON.stringify({ startDate: '2026-12-01', endDate: '2026-12-18', cleanQuery: 'what did Bob say' });

describe('RagService', () => {
  it('searches inside the date window the model extracted and answers from the chunks', async () => {
    const { chat, embedding, chunks, service } = setup(window);

    const res = await service.ask('u1', 'what did Bob say this month');

    expect(embedding.embed).toHaveBeenCalledWith(['what did Bob say']);
    expect(chunks.searchTopK).toHaveBeenCalledWith({
      userId: 'u1', startDate: '2026-12-01', endDate: '2026-12-18', queryEmbedding: [0.5], topK: 5,
    });
    const answerPrompt = chat.complete.mock.calls[1][0][1].content;
    expect(answerPrompt).toContain('[Fragment 1 | meeting 10/12/2026');
    expect(answerPrompt).toContain('Bob agreed');
    expect(answerPrompt).toContain('Question: what did Bob say');
    expect(res).toEqual({
      answer: 'He agreed on 10/12.',
      window: { startDate: '2026-12-01', endDate: '2026-12-18' },
      sourceChunks: [{ trackId: 't1', createdAt: chunk.createdAt, distance: 0.2 }],
    });
  });

  it('recall returns the window and chunks without asking for an answer', async () => {
    const { chat, service } = setup(window);

    const res = await service.recall('u1', 'q', 6);

    expect(res.chunks).toEqual([chunk]);
    expect(res.window.cleanQuery).toBe('what did Bob say');
    expect(chat.complete).toHaveBeenCalledTimes(1);
  });

  it.each(['not json', '{"startDate":"2026-12-01","endDate":"2026-12-18"}'])(
    'fails with 500 when the date window reply is %j',
    async (reply) => {
      const { chunks, service } = setup(reply);

      await expect(service.ask('u1', 'q')).rejects.toBeInstanceOf(InternalServerErrorException);
      expect(chunks.searchTopK).not.toHaveBeenCalled();
    },
  );
});
