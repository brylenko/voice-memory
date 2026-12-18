# Follow-ups: chore/nest11-terminus

Found in pre-PR review. Each one needs a decision, not just code.

- [ ] Decide what happens to outbox dead letters (`nest_outbox.dead_letters`). They are kept forever on purpose: a dead `billing.consume-minutes` message is unbilled usage, so purging on a timer is a money decision. Options: alert on new dead letters, a manual requeue/purge endpoint, or a long retention. `src/queue/outbox-retention.cron.ts:7` — trigger: a user blocks the bot → `notify.track-ready` fails 20 times → the row stays.
- [ ] `src/streaming/live-track.service.ts:73` — live (watch) tracks are marked COMPLETED without writing `track.completed`: no minutes are charged (true before this PR too), and chunks are embedded after the commit, so an embedding failure leaves a COMPLETED track with no RAG chunks. Product question first: should live tracks be billed?
- [ ] sdlc `spec-presence` gate fails on 47 files: 45 changed only in import specifiers (`.js`, `import type`), plus `src/queue/track-completed.event.ts` (constants only) and `src/audio-ingest/adapters/inbound/telegram/calendar-callback.service.ts` (one line now calls the shared `isCalendarTag`, covered by `calendar-tags.spec.ts`). Green needs either specs for files nobody changed the behaviour of, or an `ignore` rule in `sdlc.config.json`.
