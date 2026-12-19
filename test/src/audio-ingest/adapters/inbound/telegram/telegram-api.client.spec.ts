import { htmlEscape } from '../../../../../../src/audio-ingest/adapters/inbound/telegram/telegram-api.client.ts';

describe('htmlEscape', () => {
  it('escapes the characters Telegram HTML parse mode treats as markup', () => {
    // Unescaped, "R&D <review>" makes Telegram reject the message: "can't parse entities".
    expect(htmlEscape('R&D <review> & "Q1"')).toBe('R&amp;D &lt;review&gt; &amp; "Q1"');
  });

  it('escapes & first, so an existing entity is not left half-escaped', () => {
    expect(htmlEscape('&lt;')).toBe('&amp;lt;');
  });
});
