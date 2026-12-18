# Follow-ups: chore/nest11-terminus

Open: none.

Closed on this branch:

- [x] Outbox dead letters: kept on purpose; `src/scripts/outbox-dead-letters.ts` lists, requeues and purges them by id (290f348).
- [x] spec-presence gate: every changed file has a spec in `test/src`; the broken `src/scripts/backfill-tasks.ts` was deleted (4302bd0).
- [x] Calendar buttons: `cal_db_link` uuid `LIKE`, missing decrypt and the webhook 500 (f5ee491, 0bdcb44); `cal_link` 16-char id lookup (f5ee491); buttons scoped to the caller's own tracks (4c3e0a6).
- [x] Live (watch) tracks are billed: `LiveTrackService.finalize` stores the chunks first, then writes duration, COMPLETED and `track.completed` in one transaction; `notify.track-ready` skips tracks without a summary.
