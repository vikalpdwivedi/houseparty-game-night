# Release QA — November 14, 2026

Validation performed November 13, 2026 (final emulator output at 18:23:54 UTC).

**Recommendation: NO-GO for unconditional party readiness until the physical acceptance checklist below is completed. Automated release gate: PASS.** No critical authorization, duplicate-scoring or stale-buzzer defect was reproduced. This is not live-device sign-off.

## Revision and isolation

- Repository: `vikalpdwivedi/houseparty-game-night`.
- Validated application/base SHA: `7069aa0280053355445adc46a18d0f51dfc51b98` (`feat/integration`).
- QA branch: `codex/release-qa-final`; isolated worktree: `/private/tmp/houseparty-release-qa`.
- Initial checkout was `codex/game-mechanics` at `936446156a034c5aa52085c0c98eb54338fc036f`, clean; it was left untouched. Local and fetched remote integration heads matched the expected SHA. A final `git ls-remote` still returned the expected integration SHA and no existing remote QA branch.
- `git merge-base --is-ancestor <head> HEAD` exited 0 for each of `c50fdfd`, `61ea75f`, `9364461`. Existing merge commits are `62199cf`, `3b7556a`, `7069aa0`; none were replayed or merged by QA.
- `git diff c50fdfd 9364461 -- vite.config.ts firebase.json .firebaserc` was empty. Hosting preflight and duplicate Hosting files remain unchanged. Frozen shared contracts, application source, dependencies, rules, assets and question content remain unchanged.
- This QA commit adds tests and this report only. Its final SHA is recorded in the delivery/PR (avoids a self-referential commit hash).

## Executed commands and results

Environment: Node `v24.14.0` (meets 20+), Temurin OpenJDK `21.0.11` LTS, Vite `6.4.6` from lockfile.

```sh
npm ci
npm run test:emulator
VITE_FIREBASE_API_KEY=demo-compile-only VITE_FIREBASE_AUTH_DOMAIN=demo-houseparty.firebaseapp.com VITE_FIREBASE_DATABASE_URL=https://demo-houseparty-default-rtdb.firebaseio.com VITE_FIREBASE_PROJECT_ID=demo-houseparty VITE_FIREBASE_APP_ID=1:123456789:web:dummy VITE_USE_FIREBASE_EMULATORS=false npm run build
git diff --check
```

| Check | Result | Observed evidence |
| --- | --- | --- |
| Install | PASS | `npm ci`: exit 0; 862 packages added in 9 seconds; deprecation warnings only |
| Baseline emulator suite | PASS | 15 tests passed, 0 failed, 0 skipped, 0 cancelled; exit 0; 1515.409959 ms |
| Final expanded emulator suite | PASS | 19 tests passed, 0 failed, 0 skipped, 0 cancelled; exit 0; 2131.446125 ms |
| Compile-only production-mode build | PASS | TypeScript and Vite exit 0; 120 modules; 1.50 seconds; HTML 0.42 kB, CSS 14.38 kB, JS 689.26 kB |
| Hosting preflight negative cases | PASS | Missing config, emulator=true and absent emulator flag each rejected; sentinel values absent from errors |
| Whitespace patch validation | PASS | `git diff --check` exit 0 |

Build warnings: database module is both statically and dynamically imported; JS chunk exceeds 500 kB. Neither prevented the build. Dependency deprecation warnings were observed; no dependency upgrade or security audit was part of this release QA.

One attempted expanded emulator run failed before tests because sandbox port binding returned EPERM on 4400/4500/9000 (exit 2). It was rerun with local-port permission and passed all 19 tests. A sandboxed remote-head check similarly hit DNS restrictions and succeeded when rerun with network permission. These were environment failures, not application failures. Permission-denied Firebase warnings in the passing suite are expected assertions of rejected writes.

The emulator script is exactly `firebase emulators:exec --only database --project demo-houseparty "npm test"`. Only dummy fixtures were written. Rules-unit-testing authenticated contexts simulate identity; the Auth emulator and actual email/password/anonymous sign-in were not exercised. The bundle used all five safe dummy values and explicit emulator=false solely to compile; it was never served against Firebase or deployed.

## PASS / FAIL / NOT VERIFIED matrix

| Area | Status | Evidence / boundary |
| --- | --- | --- |
| Merge ancestry / preserved Hosting preflight | PASS | Git ancestry checks and empty Hosting comparison above |
| Private question access | PASS | Anonymous and unauthenticated reads denied; host read allowed; player private write denied |
| Host escalation / roster / scores | PASS | Own allowlist assignment, another player's roster write, invalid team, team switch outside lobby, direct score, ledger and control tampering denied |
| Invalid buzz claims | PASS | Spoofed player, mismatched instance, client timestamp, missing timestamp, extra property, wrong team, nonmember and ineligible exclusive team denied |
| Two-client simultaneous race | PASS | Promise.allSettled of two transactions confirms exactly one committed winner; persisted winner is one of the two contenders |
| Late / stale claims | PASS | Existing-winner transaction returns committed=false; stale transactions reject and create no record; closed phase and wrong round denied |
| Reset eligibility | PASS | Existing emulator test simulates reset state: attempted A rejected, eligible B allowed, old instance rejected. Public reset service reviewed; full button-to-service flow NOT VERIFIED |
| Jeopardy | PASS | 4 categories × 100/200/300/400, 16 exact awards total 4000, completed selection guards and disabled host/TV tiles |
| Central totals / repeated rounds | PASS | Four rounds including repeated Jeopardy; 1000 total survives normalization and navigation; fresh RTDB client recovery also tested |
| Comeback | PASS | Later-half timing, 300 minimum and 30% boundary, disabled policy, single use, exclusive attempt, correct caps at +300 extra, wrong consumption/penalty toggle, no Daily Double stacking |
| Progression / idempotency / undo | PASS | Duplicate action IDs do not add scores; repeat completion rejected; undo after round change preserves original ledger context and reverses once; fresh emulator client recovers totals/card/completion |
| Public question projection | PASS | Explicit projection excludes answer and unknown fields; import validation tested |
| QR target / view model / gates | PASS | New tests verify origin + `/join/DUMMYROOM`, stale winner isolation, phase-derived open state, offline/loading/missing/error markup |
| Host login / allowlist UI | NOT VERIFIED end to end | Reviewed email/password sign-in, allowlist check, sign-out on nonhost, route auth gate and server rules; actual Firebase Auth flow untested |
| TV / Join subscription lifecycle | NOT VERIFIED in browser | Reviewed onValue session and .info/connected subscriptions, error callbacks and effect cleanup; engine fresh-client read passed, React reconnect timing untested |
| Phone pending / winner / locked / offline | NOT VERIFIED in browser | Reviewed PENDING until transaction settles, server-confirmed winner, team lockout, instance reset and offline disable; rendering/gesture/network sequence untested |
| Responsive layouts / QR scanning | NOT VERIFIED | CSS reviewed: 44px button minimum, phone safe-area/dvh sizing, TV flex/grid sizing and responsive breakpoints. No browser screenshots, physical TV, phones or camera scan |
| Production configuration / production rules state | NOT VERIFIED | Deliberately no production reads, writes or deployment; local rule file validated in demo emulator only |

New regressions: `tests/emulator.test.ts` adds malformed/exclusive/late claim and ledger/control/private-write checks. `tests/release-ui.test.ts` adds three pure/static-render tests; these do not establish live browser coverage. Existing mechanics tests are pure reducers/static rendering; four final tests use the actual RTDB emulator. Race coverage is a two-client emulator race, not a network-latency or physical-device stress test.

Operational limitations from inspection: only the Live host tab pauses all controls when offline; Teams and Editor do not implement the same connection lockout. Their writes may wait for reconnection. Do not issue host edits offline; validate this behavior manually. TV uses overflow clipping, so long authored prompts, answers and crowded rosters require real-screen inspection. No reproduced release-blocking source defect justified an application change.

## Manual acceptance — ALL ITEMS NOT VERIFIED

Run only against a separately authorized dummy environment/session; this QA task does not authorize production writes or touching TESTPARTY/existing sessions. Physical phones cannot use the desktop's `127.0.0.1` emulator addresses: arrange a safe reachable emulator configuration/network separately before running. Do not scan a dummy compile-only production-mode build and expect functional Firebase access.

- [ ] Record TV resolution/browser, phone models/OS/browsers, host browser, network and dummy session ID. Use a real 16:9 TV and two physical phones, one per team.
- [ ] Sign in as host; verify an ordinary/nonallowlisted account cannot open controls or author questions. Verify logout removes host controls. Use only dummy questions and answers.
- [ ] Create dummy rounds with unique IDs, including repeated Jeopardy; author four categories with 100–400 tiles. Confirm future answers/questions are absent from TV and phone public views.
- [ ] Scan the TV QR with both phone cameras. Confirm same-origin join route and exact dummy room. Join opposite teams; refresh both phones and confirm membership returns without duplicate roster entries.
- [ ] Open a question and buzz simultaneously at least ten times, alternating likely winner. Confirm exactly one server-confirmed winner on host/TV/phones, pending before confirmation and locked loser; no optimistic false win.
- [ ] Score wrong; advance to next team's attempt. Confirm previous team is blocked, remaining eligible team can buzz, and late old-question requests do not win. Test explicit reset-everyone and exclusive Comeback eligibility separately.
- [ ] Award all Jeopardy point values, confirm exact central totals, completed tiles disabled, question closure/progression and same game type played twice. Retry an uncertain score action and verify no duplicate.
- [ ] Test Comeback before/after midpoint, below/at both deficit boundaries, declaration before selection, +300 extra cap, wrong answer consumption, single use and Daily Double rejection.
- [ ] Change round, undo the last award, refresh host/TV/phones and verify one reversal, original event context, unchanged card consumption and completed tiles.
- [ ] Disconnect each phone during a pending buzz and reconnect; confirm no false winner, clear offline/retry state and correct recovered winner. Refresh a new browser client mid-round and confirm totals/phase/winner.
- [ ] Disconnect host/TV; inspect offline feedback and restored subscriptions. Confirm no unintended queued host actions, especially Teams/Editor edits. Do not continue scoring until connected.
- [ ] Inspect TV lobby with expected roster size, 4×4 board, long dummy prompt/image/answer and winner banner at actual viewing distance; confirm no clipped information. Test phone portrait/landscape, small viewport, keyboard and touch targets.
- [ ] Record tester, date, results and unresolved failures here before party GO. Any authorization, duplicate-score or stale-winner failure is a blocker.

## Safety record

No production Firebase writes, deployments, production rule changes, real questions, TESTPARTY access, existing live-session access, credentials files, master changes, force pushes or merges were performed. Only the new QA branch is intended for publication as a draft PR targeting `feat/integration`. Generated `dist`, dependency directories and ignored emulator logs are excluded from the commit.
