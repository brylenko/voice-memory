import { RagMemoryRecallAdapter } from '../../../../../src/assistant/adapters/outbound/rag-memory-recall.adapter.ts';

function setup() {
  const rag = {
    recall: jest.fn().mockResolvedValue({
      window: { startDate: '2026-12-01', endDate: '2026-12-18', extra: true },
      chunks: [
        { text: 'near', distance: 0.75, createdAt: '2026-12-10T09:00:00Z' },
        { text: 'far', distance: 0.76, createdAt: '2026-12-11T09:00:00Z' },
      ],
    }),
  };
  const items = Array.from({ length: 10 }, (_, i) => ({ summary: `s${i}`, at: `2026-12-18T0${i}:00:00Z` }));
  const days = { getDay: jest.fn().mockResolvedValue({ items, digest: 'busy day' }) };
  return { rag, days, adapter: new RagMemoryRecallAdapter(rag as never, days as never) };
}

describe('RagMemoryRecallAdapter', () => {
  it('keeps chunks within 0.75 and adds the last 8 day summaries', async () => {
    const { rag, days, adapter } = setup();

    const res = await adapter.recall('u1', 'what happened today', { includeDay: true, tzOffsetMinutes: 120 });

    expect(rag.recall).toHaveBeenCalledWith('u1', 'what happened today', 6);
    expect(days.getDay).toHaveBeenCalledWith('u1', { tzOffsetMinutes: 120 });
    expect(res.facts.map((f) => f.text)).toEqual(['near', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']);
    expect(res.window).toEqual({ startDate: '2026-12-01', endDate: '2026-12-18' });
    expect(res.daySummary).toBe('busy day');
  });

  it('skips the day digest when not asked', async () => {
    const { days, adapter } = setup();

    const res = await adapter.recall('u1', 'q', { includeDay: false, tzOffsetMinutes: 0 });

    expect(days.getDay).not.toHaveBeenCalled();
    expect(res.facts).toHaveLength(1);
    expect(res.daySummary).toBeNull();
  });
});
