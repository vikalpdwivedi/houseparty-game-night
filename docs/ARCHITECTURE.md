# Architecture V2 — mandatory coordination contract

## Time constraint
Playable by Nov 14, 2026. Ship working core first; polish later. Free Spark-tier Firebase, React/Vite, TypeScript. No Express, Cloud Functions, paid APIs, Firestore, or custom WebSocket server. Use classic Firebase Hosting.

## Ownership
- **Codex**: `src/firebase/**`, `src/game/**`, `database.rules.json`, Firebase integration tests; auth/session/buzzer/score services. Do NOT edit `src/App.tsx` or presentation components without coordination.
- **Claude**: `src/App.tsx`, `src/screens/**`, `src/components/**`, `src/styles.css` (or associated UI CSS), TV/host/mobile routes, animations. Do NOT modify security rules, scoring, Firebase services, or canonical `src/shared/types.ts` without coordination.
- **Shared, frozen**: `src/shared/types.ts`, `src/shared/gameRegistry.ts`; propose any change before writing.

## 3 clients / 1 source of truth
TV: subscribes to public state, no score mutation. Players: anonymous Firebase Auth, join one team, buzzer submissions only. Sejal: authenticated Email/Password Auth, host UID explicitly authorized in DB allowlist manually; scores/round controls/private question editing. Use Firebase Realtime Database subscriptions; React component state is not authoritative.

## Data and security
- Place unrevealed questions, answer keys, full question banks under a **separate private path**, readable/writable ONLY by host UID. Do NOT put sensitive child nodes underneath publicly readable parents (Realtime Database rules cascade).
- Public state contains ONLY current revealed prompt and images, phase, winner, scores, teams, and already revealed answers if any. Future questions and secret answers must never ship in JS/assets/source maps.
- Session code is not a password. Restrict writes with Auth UID and rules, never with a secret in client code.
- Host bootstrap can be done through Firebase console allowlist (`/hostAllowlist/{sejalUid}: true`) after registering Sejal. Codex must document exact steps and prevent users from self-assigning host.
- Deny all by default and test denial cases from anonymous users. No project admin/service-account keys in app.

## Buzzer first-wins
- Open only for a unique questionInstanceId; use a new instance for each displayed question.
- Players send a transactional create-if-empty write at `/sessions/{id}/buzzers/{questionInstanceId}/winner` (or equivalent). Server rules validate auth UID, current question, phase, eligibility, and absent winner. Team membership must be validated against server state.
- Winner is based on first successful server commit, not client clock. UI must display PENDING until confirmed. Tie/resubmission behavior and lockout must be tested across phones.
- Host has emergency buzzer reset and manual award if device fails.

## Scoring / comeback
- One central host-authorized scoring service. Track score events with unique idempotency keys. Never let a player directly write team scores.
- A correct answer gains base points; an incorrect answer may deduct base points depending on round policy. Host can undo corrections via a compensating score event. Reconnect must not duplicate scores.
- Comeback Card eligibility: trailing team, later half, at least 30% behind AND >=300 point deficit (configurable); 1 use / team / match; 2x correct reward, max +300 *extra* bonus by default; wrong consumes card and applies normal penalty; cannot stack with Daily Double. Keep these defaults editable in setup.
- Jeopardy higher points remain meaningful; bonus is opt-in, never automatic. For Jeopardy, host declares comeback **before selecting the question**, and recipient team gets an exclusive attempt. Other modules may disable cards.

## Modular games
- Persist `roundOrder` and `rounds` with a UNIQUE round instance ID plus `gameType`, so same type can appear twice.
- Central state owns navigation, points, teams, player membership, score events, completed question ids. Modules render their own question/board and ask scoring service to apply outcomes.
- First games: trivia/Know Your Hosts, Jeopardy 4x4 categories with point grid, Fun with Flags. No complex drag/drop editor. Sejal can author/import questions, edit categories and subject host. Use mock data for dev.

## Snapshot and refresh
Public state and scores are loaded from RTDB on every route; refresh, mid-round rejoin, and loss of network should recover. Don't rely on localStorage to be authoritative. Consider atomic updates for score + ledger, phase change, and question progression; never a partial duplicated increment.

## Definition of done
- Real two-phone first-winner buzzer race; refresh persistence.
- Public question only on TV; secret answers/future questions restricted.
- Host can navigate, reveal, mark correct/incorrect, override scores, undo.
- Players choose teams, can rejoin after refresh.
- Round playlist can switch between >=2 modules and preserve total score.
- Build passes; mobile touch targets; 16:9 TV UI doesn't overflow.
