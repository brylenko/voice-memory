import { RecordingType } from '../../../../src/ai/ports/intent-classifier.port.ts';
import { OpenAiIntentClassifierAdapter } from '../../../../src/ai/adapters/openai-intent-classifier.adapter.ts';

const classify = (reply: string) =>
  new OpenAiIntentClassifierAdapter({ complete: jest.fn().mockResolvedValue(reply) } as never).classify('some speech');

describe('OpenAiIntentClassifierAdapter', () => {
  it.each([
    ['{"intent":"search_query"}', { kind: 'search_query' }],
    ['{"intent":"list_tasks"}', { kind: 'list_tasks' }],
    ['{"intent":"mark_task_done","taskHint":"call mom"}', { kind: 'mark_task_done', taskHint: 'call mom' }],
    ['{"intent":"mark_task_done"}', { kind: 'mark_task_done', taskHint: '' }],
    ['{"intent":"lecture"}', { kind: 'recording', recordingType: RecordingType.Lecture }],
    ['{"intent":"sales_call"}', { kind: 'recording', recordingType: RecordingType.SalesCall }],
  ])('maps %s', async (reply, expected) => {
    await expect(classify(reply)).resolves.toEqual(expected);
  });

  it.each(['{"intent":"podcast"}', '{}', '', 'not json'])('falls back to a meeting recording for %j', async (reply) => {
    await expect(classify(reply)).resolves.toEqual({ kind: 'recording', recordingType: RecordingType.Meeting });
  });
});
