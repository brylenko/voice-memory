import { SummaryTemplate } from '../../../../src/ai/ports/summarization.port.ts';
import { OpenAiSummarizationAdapter } from '../../../../src/ai/adapters/openai-summarization.adapter.ts';

function summarize(reply: string, text = 'transcript') {
  const complete = jest.fn().mockResolvedValue(reply);
  const result = new OpenAiSummarizationAdapter({ complete } as never)
    .summarize(text, SummaryTemplate.Meeting, new Date('2026-12-18T10:00:00Z'));
  return { complete, result };
}

describe('OpenAiSummarizationAdapter', () => {
  it('maps the model reply to summaries, open tasks, tags and the event date', async () => {
    const { result } = summarize(JSON.stringify({
      executive: 'E', actionItems: 'A', keyDecisions: 'K', detailed: 'D',
      tasks: [{ text: ' call Bob ' }, { text: '' }, { text: 5 }, null],
      tags: ['call', '', 7, 'a', 'b', 'c', 'd', 'e'],
      eventDate: '2026-12-20T15:00:00Z',
    }));

    const res = await result;
    expect(res.summaries).toMatchObject({ executive: 'E', actionItems: 'A', keyDecisions: 'K', detailed: 'D' });
    expect(res.summaries.tasks).toEqual([{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), text: 'call Bob', done: false }]);
    expect(res.tags).toEqual(['call', 'a', 'b', 'c', 'd']);
    expect(res.eventDate).toEqual(new Date('2026-12-20T15:00:00Z'));
  });

  it('puts the template and recording date in the prompt and caps the transcript at 12000 chars', async () => {
    const { complete, result } = summarize('{}', 'x'.repeat(13000));
    await result;

    const [messages, opts] = complete.mock.calls[0];
    expect(messages[0].content).toContain('Recording date (for resolving relative dates): 2026-12-18');
    expect(messages[0].content).toContain('Recording type: meeting');
    expect(messages[1].content).toHaveLength(12000);
    expect(opts).toEqual({ temperature: 0.2, responseFormatJson: true });
  });

  it('fills missing fields with empty values', async () => {
    await expect(summarize('{"eventDate":"soon"}').result).resolves.toEqual({
      summaries: { executive: '', actionItems: '', keyDecisions: '', detailed: '', tasks: [] },
      tags: [],
      eventDate: null,
    });
  });

  it('returns an empty summary when the reply is not JSON', async () => {
    const res = await summarize('Sorry, I cannot').result;

    expect(res.summaries.executive).toBe('');
    expect(res.tags).toEqual([]);
  });
});
