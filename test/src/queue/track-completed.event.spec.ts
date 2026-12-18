import 'reflect-metadata';
import { TRACK_COMPLETED_TOPIC, type TrackCompletedPayload } from '../../../src/queue/track-completed.event.ts';
import { TrackCompletedHandlers } from '../../../src/queue/track-completed.handlers.ts';

describe('track.completed', () => {
  it('keeps its topic name: undelivered rows in nest_outbox.messages carry it', () => {
    expect(TRACK_COMPLETED_TOPIC).toBe('track.completed');
  });

  it('carries only the track id, never transcript text', () => {
    const payload: TrackCompletedPayload = { trackId: 't1' };
    // @ts-expect-error the payload has no room for the (encrypted) text
    const leaky: TrackCompletedPayload = { trackId: 't1', fullText: 'secret' };
    expect(Object.keys(payload)).toEqual(['trackId']);
    expect(leaky).toBeDefined();
  });

  it('is consumed by billing and the notification, under names stored in nest_outbox.inbox', () => {
    // Renaming a consumer makes the outbox treat every past message as new to it.
    const handlers = (name: 'consumeMinutes' | 'notifyTrackReady') =>
      Reflect.getMetadata('nestjs:outbox:handlers', TrackCompletedHandlers.prototype[name]);
    expect(handlers('consumeMinutes')).toEqual([{ consumer: 'billing.consume-minutes', topics: [TRACK_COMPLETED_TOPIC] }]);
    expect(handlers('notifyTrackReady')).toEqual([{ consumer: 'notify.track-ready', topics: [TRACK_COMPLETED_TOPIC] }]);
  });
});
