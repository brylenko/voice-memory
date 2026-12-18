import { DayOfWeek } from '../../../../src/audio-chunk/audio-chunk.entity.ts';
import { chunkTextBySentence, dayOfWeekOf } from '../../../../src/common/services/text-chunker.util.ts';

describe('chunkTextBySentence', () => {
  it('keeps whole sentences together up to the target size', () => {
    expect(chunkTextBySentence('One two. Three four! Five six?', 21)).toEqual(['One two. Three four!', 'Five six?']);
  });

  it('collapses whitespace and keeps a trailing sentence without punctuation', () => {
    expect(chunkTextBySentence('  Hello\n\nworld.   And more  ')).toEqual(['Hello world. And more']);
  });

  it('never splits inside a sentence, even a long one', () => {
    const long = 'a'.repeat(50) + '.';
    expect(chunkTextBySentence(`${long} Short.`, 10)).toEqual([long, 'Short.']);
  });

  it('returns nothing for blank text', () => {
    expect(chunkTextBySentence('   ')).toEqual([]);
  });
});

describe('dayOfWeekOf', () => {
  it('maps a local date to its weekday', () => {
    expect(dayOfWeekOf(new Date(2026, 11, 18))).toBe(DayOfWeek.Friday);
    expect(dayOfWeekOf(new Date(2026, 11, 20))).toBe(DayOfWeek.Sunday);
  });
});
