import { OpenAiEmbeddingAdapter } from '../../../../src/ai/adapters/openai-embedding.adapter.ts';

describe('OpenAiEmbeddingAdapter', () => {
  it('returns one vector per text, in order', async () => {
    const create = jest.fn().mockResolvedValue({ data: [{ embedding: [1, 2] }, { embedding: [3, 4] }] });
    const adapter = new OpenAiEmbeddingAdapter({ client: { embeddings: { create } } } as never);

    await expect(adapter.embed(['a', 'b'])).resolves.toEqual([[1, 2], [3, 4]]);
    expect(create).toHaveBeenCalledWith({ model: 'text-embedding-3-small', input: ['a', 'b'] });
  });
});
