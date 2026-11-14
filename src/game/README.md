# Game engine handoff for Claude

UI integration is still required. Import services from `src/game/index.ts`; do not copy secret question banks into UI fixtures or public round configs. Shared types and UI files remain unchanged.

## Wire clients

1. Mobile: `await signInPlayer()` restores local Firebase Auth persistence. `joinTeam(sessionId, 'A' | 'B', displayName)` writes only the authenticated player's roster node. Team switching is allowed only in the lobby; existing membership survives refresh. Never treat localStorage as membership authority.
2. TV/mobile/host: call `loadSession` or `subscribeSession(id, next, error)`. They return `SessionRecord`, whose `.state` is the frozen `MatchState`. Empty RTDB collections are normalized; team memberIds are derived from players. Dispose subscription callbacks on route changes. Missing room yields null; display errors and reconnect status.
3. Host: `signInHost(email,password)` requires a manually allowlisted UID. There is no registration or host-claim API. `createSession(id, rounds, names?, policy?)` rejects duplicate IDs. Give every playlist appearance its own `newId()`, including repeated game types. For safety, public round `.config` is currently empty; keep future questions under privateQuestions and coordinate any public config additions.
4. Host flow: `startRound` → `showQuestion(questionId, dailyDouble?)` → `openBuzzers`. `showQuestion` publishes only an explicit safe prompt projection, creates a fresh question instance, and clears the previous answer. The bank's question IDs must be unique across a match.
5. Buzz: `buzz(sessionId, instanceId, teamId)` returns a promise. Show PENDING until it resolves; catch rejection and enable recovery/retry UI. Only `{status:'won'}` confirms this attempt. Subscribe via `subscribeWinner`; a winner locks the UI even though state.phase remains 'buzzing' until host adjudication. Never arbitrate using phone clocks. `committedAt` is a server timestamp; first committed create wins.
6. Host: `score(id,{id: stableActionId,teamId,reason:'correct'|'incorrect',penalizeIncorrect?:boolean})` verifies winner. Generate action ID ONCE per host action, retain it for retries. `manualAward:true` explicitly permits emergency device-failure awards. Correct closes the question. Incorrect locks it; `resetBuzzer` excludes the previous team and opens a new instance for another attempt. Old instance taps fail. `resetBuzzer(id,true)` allows previous teams to buzz, but a team already adjudicated cannot score that question again. `finishQuestion` closes an unanswered/exhausted question. `revealAnswer` publishes only the current answer.
7. `score` also accepts `reason:'manual',delta` and `reason:'undo',reversesEventId`. Undo is a compensating ledger event, can occur once per original event, and adjusts totals only; it does not reopen questions or restore consumed comeback cards. Use manual adjustment to correct an adjudication after closing.
8. Comeback: call `declareComeback(id,team)` before `showQuestion`. Defaults: later half of playlist (for an odd playlist, middle round qualifies), >=30% and >=300 behind; one use/team; exclusive attempt; correct adds min(basePoints,300) extra; incorrect consumes it with normal penalty. No Daily Double stacking. Policy is supplied at session creation. No bonus is automatic.
9. `setScreen`, `startRound`, `finishQuestion`, and `finishMatch` persist navigation. Screen rendering must follow subscriptions. Host scoring and state/ledger changes use a single session transaction; player buzz transactions contend at the winner node. Do not use `set` on the whole session.

## Authoring

`saveQuestion`, `deleteQuestion`, `loadQuestion`, `subscribeQuestions` and `importQuestions` operate only on `/privateQuestions/{sessionId}`. Hosts can import JSON arrays or CSV with header `id,roundId,prompt,answer,basePoints` plus optional `category,imageUrl,subjectHostId`. Quoted commas/newlines are supported. IDs, positive integer points, HTTPS image URLs, required fields, and duplicate IDs are validated. Import validates the whole batch then atomically merges by ID. Authoring edits do not alter an already published prompt; reveal reads the current bank answer. Avoid editing the active question during play.

## Data map / contract additions

Public `/sessions/{id}` contains `{state: MatchState, control, buzzers}`. Control includes policy, attempted teams, comeback declaration, scoring/undo deduplication. No secrets belong there. Private question bank is a separate root so public read grants cannot cascade into secrets. `/hostAllowlist` is administrator-writable only. Public session routes are intentionally readable without auth for TV; session IDs are not passwords. Team roster names and UIDs are therefore public.

No changes to frozen shared contracts are proposed. The wrapper is engine-owned; UI can subscribe to it and pass `.state` into its views. Winner comes from `.buzzers[currentQuestionInstanceId]?.winner`. Private question data must be loaded only on the authenticated host route. Frontend public assets and network-accessible image URLs must not encode answers.

## Verification

`npm test` runs pure tests and skips emulator tests unless FIREBASE_DATABASE_EMULATOR_HOST is set. `npm run test:emulator` starts an isolated demo RTDB with real security rules, runs the suite, and shuts down. See docs/FIREBASE_SETUP.md for setup and remaining real-device acceptance checks.

## Pre-game buzzer test

Engine-owned exports (no frozen shared contract changes):

```ts
interface TestAttempt { epoch: string; teamId: TeamId; playerUid: string; committedAt: number }
interface BuzzerTestSnapshot {
  active: boolean;
  epoch: string | null;
  confirmed: Partial<Record<TeamId, TestAttempt>>;
}
// Host operations return Promise<SessionRecord>:
startBuzzerTest(sessionId: string)
resetBuzzerTest(sessionId: string)
stopBuzzerTest(sessionId: string)
// Requires existing Firebase authentication and registered team membership:
testBuzz(sessionId: string, epoch: string, teamId: TeamId): Promise<{
  status: 'confirmed' | 'already-confirmed'; attempt: TestAttempt;
}>
subscribeBuzzerTest(sessionId: string, onUpdate: (s: BuzzerTestSnapshot) => void,
  onError: (e: Error) => void): () => void
```

Host start/reset creates a fresh UUID once, outside transaction retries, under
`/sessions/{id}/control/buzzerTest: { active, epoch }`. Both activate testing in
an idle lobby only, before any round, question, completed question or score event.
Stop preserves the epoch and confirmations but rejects new submissions. Reset
changes the visible epoch; old records remain stored and cannot receive new writes.
`startRound` sets durable `control/matchStarted: true` and disables the test in
the same existing session transaction. Rules prevent removing that guard from
an existing session, including after returning to the lobby. Legacy sessions with
active rounds or progress are also ineligible. Trusted hosts can still delete an
entire session under existing session administration rules; this guard is not an
administrator audit log.

Confirmations live separately at `/buzzerTests/{id}/{epoch}/{A|B}`. These are public
like the roster; no questions or answers belong here. Only the authenticated
rostered member of that team may create its slot, with server timestamp. No client,
including hosts, has overwrite/delete rights on this separate root. Firebase rules
check the current active epoch, lobby state and durable guard at commit time.
There is no cross-team winner: both teams can confirm independently. A duplicate
returns the stored team attempt, which may belong to a different teammate.

Show pending until the promise resolves. `applyLocally: false` prevents optimistic
transaction confirmation. Offline calls reject; connection loss during a write
rejects with an unknown-confirmation error. Firebase cannot cancel a write already
sent or queued when connectivity drops: it may commit on reconnect if the same
test remains active. Subscribe to recover authoritative state. Reset, stop and
round start reject any queued submission that reaches the server afterward.
A commit serialized before shutdown is valid history but cannot alter gameplay.
Subscription loading does not emit a snapshot: initialize the UI as loading until
its first callback. An empty `confirmed` object means Firebase delivered an empty
set for that epoch, or the session has no descriptor. The API signature is unchanged.
The listener stays attached across unrelated session updates and stop for the same
epoch. Stop immediately emits `active: false` with the loaded confirmations. Reset
switches listeners, waits for the new epoch's data, and never emits old confirmations
under the new epoch. Identical snapshots, including unchanged reconnect data, are
suppressed. Initial snapshots and reconnect recovery describe stored state; they
are not new buzz events and must not independently trigger historical sounds.
Ignore `confirmed` for success UI whenever `active` is false.
Dispose subscriptions on unmount. There is no sound playback in this backend.

The DB-parameter helpers (`commitTestBuzz`, `subscribeBuzzerTestDatabase`) and pure
`applyBuzzerTest` reducer support emulator verification; UI should use the five
public service functions above. Authorization always comes from security rules,
not those helpers or their caller-supplied player UID.

### Buzzer-test verification — November 14, 2026

On `codex/pre-game-buzzer-test`, based on integration `7069aa0`, executed with
Node 24.22.2 and the Database Emulator using actual `database.rules.json`:
`npm run test:emulator` — 20 passed, 0 failed, 0 skipped. Five new test cases
cover host lifecycle; concurrent A/B commits and same-team duplicates; spoofing
and gameplay-write denials; round-start races and durable guard; offline rejection
and queued writes rejected after reset, stop and round start. Existing race,
permissions, scoring, comeback and multi-round recovery tests also passed.
`npm run build` — passed using non-production demo Firebase values and
`VITE_USE_FIREBASE_EMULATORS=false` to satisfy the Hosting preflight. Existing
bundle-size and mixed static/dynamic Firebase import warnings remain. No production
Firebase data, TESTPARTY, deployment, UI or frozen shared contract was modified.
Physical-phone/audio integration remains for the UI workstream.

### PR #5 subscription review verification

Re-ran `npm run test:emulator`: 23 passed, 0 failed, 0 skipped. Three additional
regressions verify first-subscription stored data without placeholder empties,
unchanged-epoch session updates and stop without confirmation loss, populated/empty
reset epochs, and unchanged/changed confirmation recovery after reconnect. Existing
security, score, question, normal buzzer, comeback and multi-round tests still pass.
Re-ran `npm run build` successfully with the same isolated demo configuration;
existing bundle/import warnings remain. The Claude handoff above defines loading
without adding fields or changing the agreed signatures.
