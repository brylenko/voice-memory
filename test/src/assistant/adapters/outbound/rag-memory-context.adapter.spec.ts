import { RagMemoryContextAdapter } from '../../../../../src/assistant/adapters/outbound/rag-memory-context.adapter.ts';

describe('RagMemoryContextAdapter', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-12-18T10:00:00Z')));
  afterEach(() => jest.useRealTimers());

  it('searches the last year and drops chunks farther than 0.6', async () => {
    const embedding = { embed: jest.fn().mockResolvedValue([[0.1, 0.2]]) };
    const chunks = {
      searchTopK: jest.fn().mockResolvedValue([
        { text: 'close', distance: '0.6', createdAt: '2026-12-01T09:00:00Z' },
        { text: 'noise', distance: '0.61', createdAt: '2026-12-02T09:00:00Z' },
      ]),
    };
    const adapter = new RagMemoryContextAdapter(embedding as never, chunks as never);

    const facts = await adapter.findRelevant('u1', 'dentist', 3);

    expect(embedding.embed).toHaveBeenCalledWith(['dentist']);
    expect(chunks.searchTopK).toHaveBeenCalledWith({
      userId: 'u1', startDate: '2025-12-18', endDate: '2026-12-18', queryEmbedding: [0.1, 0.2], topK: 3,
    });
    expect(facts).toEqual([{ text: 'close', heardAt: new Date('2026-12-01T09:00:00Z') }]);
  });
});
