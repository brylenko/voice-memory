/**
 * Outbox message written by AudioProcessorProcessor and LiveTrackService in the
 * transaction that marks a track COMPLETED; TrackCompletedHandlers consume it after the commit.
 * Only the id travels: the track's text stays encrypted in audio_tracks.
 */
export const TRACK_COMPLETED_TOPIC = 'track.completed';
export interface TrackCompletedPayload {
  trackId: string;
}
