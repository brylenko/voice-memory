// Tags that imply a scheduled call/meeting. The track-ready message turns them into
// buttons, and the button's callback lists past recordings with the same kind of tag,
// so both sides must match the same list.
// AI is instructed to always use English for calendar-type tags.
export const CALENDAR_TAG_PATTERNS = [
  /^call$/i, /meeting/i, /interview/i, /sync/i, /zoom/i, /webinar/i, /conference/i, /lesson/i,
];

export function isCalendarTag(tag: string): boolean {
  return CALENDAR_TAG_PATTERNS.some((re) => re.test(tag));
}
