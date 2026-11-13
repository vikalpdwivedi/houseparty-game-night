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
