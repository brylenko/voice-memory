# Follow-ups: chore/nest11-terminus

Open:

- [ ] `src/streaming/live-track.service.ts:60` — live (watch) tracks are marked COMPLETED without writing `track.completed`: no minutes are charged (true before this branch too), and chunks are embedded after the commit, so an embedding failure leaves a COMPLETED track with no RAG chunks. Product question first: should live tracks be billed? Billing is a mock today.

Closed on this branch:

- [x] Outbox dead letters: kept on purpose; `src/scripts/outbox-dead-letters.ts` lists, requeues and purges them by id (290f348).
- [x] spec-presence gate: every changed file has a spec in `test/src`; the broken `src/scripts/backfill-tasks.ts` was deleted (4302bd0).
- [x] Calendar buttons: `cal_db_link` uuid `LIKE`, missing decrypt and the webhook 500 (f5ee491, 0bdcb44); `cal_link` 16-char id lookup (f5ee491); buttons scoped to the caller's own tracks (4c3e0a6).
