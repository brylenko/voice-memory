# Follow-ups: chore/nest11-terminus

Found in pre-PR review, not fixed in this PR.

- [ ] Decide what happens to outbox dead letters (`nest_outbox.dead_letters`). They are kept forever on purpose: a dead `billing.consume-minutes` message is unbilled usage, so purging on a timer is a money decision. Options: alert on new dead letters, a manual requeue/purge endpoint, or a long retention. `src/queue/outbox-retention.cron.ts:7` — trigger: a user blocks the bot → `notify.track-ready` fails 20 times → the row stays.
- [ ] `src/streaming/live-track.service.ts:73` — live (watch) tracks are marked COMPLETED without writing `track.completed`: no minutes are charged (true before this PR too), and chunks are embedded after the commit, so an embedding failure leaves a COMPLETED track with no RAG chunks. Product question first: should live tracks be billed?
- [ ] `src/queue/track-completed.handlers.ts:118` and `src/audio-ingest/adapters/inbound/telegram/calendar-callback.service.ts:22` — two copies of `CALENDAR_TAG_PATTERNS`. If one changes, the `cal_events` button lists the wrong recordings. Export one list.
- [ ] `package.json` script `typeorm` (`typeorm-ts-node-esm`) fails with "Cannot find module ts-node": `ts-node` was never installed (broken before this PR too). Add `ts-node` or drop the script.
- [ ] Under ESM `jest.mock()` no longer hoists above imports: a spec that uses it runs against the real module, silently. No linter is configured; when one is, ban `jest.mock` in favour of `jest.unstable_mockModule` + `await import()`.
- [ ] `src/queue/audio-processor.processor.ts:26-29` — `userRepo` and `queue` are injected and never used (before this PR too).
- [ ] sdlc `spec-presence` gate fails on 46 files whose only change in this PR is import specifiers (`.js`, `import type`); none of them had a spec before.
