import { isCalendarTag } from '../../../src/audio-track/calendar-tags.ts';

describe('isCalendarTag', () => {
  it.each(['call', 'Team Meeting', 'zoom-sync', 'lesson'])('%s is a calendar tag', (tag) => {
    expect(isCalendarTag(tag)).toBe(true);
  });

  it.each(['recall', 'groceries', 'idea'])('%s is not', (tag) => {
    expect(isCalendarTag(tag)).toBe(false);
  });
});
