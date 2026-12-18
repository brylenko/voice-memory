import { SKIP_TOKEN } from '../../../../src/assistant/application/answer-gate.ts';
import { topicRules } from '../../../../src/assistant/application/assistant-topic.ts';
import {
  buildAssistantMessages,
  currentRequestStart,
  REQUEST_JOIN_GAP_MS,
} from '../../../../src/assistant/application/assistant-prompt.ts';

const at = (iso: string) => new Date(iso);
const u = (text: string, iso: string) => ({ id: text, text, at: at(iso) });

describe('currentRequestStart', () => {
  it('joins utterances that follow each other within the gap into one request', () => {
    const conv = [
      u('old', '2026-12-18T10:00:00Z'),
      u('name three', '2026-12-18T10:00:30Z'),
      u('patterns', new Date(at('2026-12-18T10:00:30Z').getTime() + REQUEST_JOIN_GAP_MS).toISOString()),
    ];
    expect(currentRequestStart(conv)).toBe(1);
  });

  it('is 0 for an empty or single-line conversation', () => {
    expect(currentRequestStart([])).toBe(0);
    expect(currentRequestStart([u('hi', '2026-12-18T10:00:00Z')])).toBe(0);
  });
});

describe('buildAssistantMessages', () => {
  const conversation = [u('earlier talk', '2026-12-18T10:00:00Z'), u('what is Kafka', '2026-12-18T10:05:00Z')];
  const now = at('2026-12-18T10:05:10Z');

  it('marks only the latest request with >> and shows times in the user zone', () => {
    const [, user] = buildAssistantMessages({ conversation, memory: [], forced: false, tzOffsetMinutes: 120, now });

    expect(user.content).toContain('   [12:00] earlier talk');
    expect(user.content).toContain('>> [12:05] what is Kafka');
    expect(user.content).toContain('Personal memory:\n(nothing relevant)');
    expect(user.content).not.toContain('Day summary');
  });

  it('lets the model skip in auto mode but not when the user tapped Answer', () => {
    const auto = buildAssistantMessages({ conversation, memory: [], forced: false, now })[0].content;
    const forced = buildAssistantMessages({ conversation, memory: [], forced: true, now })[0].content;

    expect(auto).toContain(`reply with exactly ${SKIP_TOKEN}`);
    expect(forced).toContain(`Do not reply ${SKIP_TOKEN}.`);
    expect(forced).not.toContain(`reply with exactly ${SKIP_TOKEN}`);
  });

  it('states the local time with the UTC offset', () => {
    expect(buildAssistantMessages({ conversation, memory: [], forced: false, tzOffsetMinutes: -180, now })[0].content)
      .toContain('Current local time: 2026-12-18 07:05 (UTC-3).');
  });

  it('adds topic rules', () => {
    const system = buildAssistantMessages({ conversation, memory: [], forced: false, topic: 'interview_it', now })[0].content;

    for (const rule of topicRules('interview_it')) expect(system).toContain(rule);
  });

  it('for a memory question answers only from memory and the day summary', () => {
    const [system, user] = buildAssistantMessages({
      conversation, forced: false, now, memoryQuestion: true, daySummary: 'Met Bob.', tzOffsetMinutes: 60,
      memory: [{ text: 'Bob moved to Lviv', heardAt: at('2026-12-17T09:00:00Z') }],
    });

    expect(system.content).toContain('MEMORY QUESTION');
    expect(user.content).toContain('- (2026-12-17 10:00) Bob moved to Lviv');
    expect(user.content).toContain('Day summary:\nMet Bob.');
  });
});
