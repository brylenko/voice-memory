import { OpenAiTaggingAdapter } from '../../../../src/ai/adapters/openai-tagging.adapter.ts';

function tag(reply: string, transcript = 'text') {
  const complete = jest.fn().mockResolvedValue(reply);
  const result = new OpenAiTaggingAdapter({ complete } as never).extractTags(transcript, new Date('2026-12-18T10:00:00Z'));
  return { complete, result };
}

describe('OpenAiTaggingAdapter', () => {
  it('returns tags and a parsed event date', async () => {
    await expect(tag('{"tags":["call with lawyer"],"eventDate":"2026-12-20T15:00:00Z"}').result)
      .resolves.toEqual({ tags: ['call with lawyer'], eventDate: new Date('2026-12-20T15:00:00Z') });
  });

  it('sends the recording date and at most 4000 characters, asking for JSON', async () => {
    const { complete, result } = tag('{"tags":[]}', 'x'.repeat(5000));
    await result;

    const [messages, opts] = complete.mock.calls[0];
    expect(messages[1].content).toBe(`Recording date: 2026-12-18\n\nTranscript:\n${'x'.repeat(4000)}`);
    expect(opts).toEqual({ temperature: 0, responseFormatJson: true });
  });

  it('keeps at most 5 string tags and accepts a bare array', async () => {
    await expect(tag('["a", 1, "b", "c", "d", "e", "f"]').result).resolves.toEqual({ tags: ['a', 'b', 'c', 'd', 'e'], eventDate: null });
  });

  it.each(['not json', '{"tags":"x","eventDate":"someday"}', '{"eventDate":""}'])('degrades to no tags and no date for %j', async (reply) => {
    await expect(tag(reply).result).resolves.toEqual({ tags: [], eventDate: null });
  });
});
