# UI integration notes (feat/integration)

Mock adapter removed. `src/components/liveSession.ts` subscribes via `subscribeSession` (+ `.info/connected`) and maps `SessionRecord` -> `UiSession`. TV, host and phone all render from that one RTDB state; nothing is held in localStorage except Firebase Auth persistence.

- Routes: `/tv/:id`, `/host/:id` (email/password + allowlist, then create-session if missing), `/join/:id` (anonymous auth, `joinTeam`, `buzz`).
- Jeopardy board metadata: host publishes `{id, category, points}` tiles into the round's public `config.tiles` (auto on entering a Jeopardy round, or "Republish board"). Prompts/answers stay in `/privateQuestions`. Tile ids are the question ids, so use non-revealing ids.
- Host action ids (`newId`) are held stable across retries until success; undo targets last non-undone event.
- Phone buzzer: PENDING until the transaction resolves; rejection shows a retry message; offline => "RECONNECTING"; attempted/ineligible teams blocked.
- Persona images are public placeholders in `public/hosts`. Team persona assignment is in Host > Teams.
- Not done: QR code (URL shown), comeback policy edits after creation (fixed at session creation per engine).

## Smoke test (needs `.env.local` or emulators per docs/FIREBASE_SETUP.md)
1. Host signs in, creates a session; TV `/tv/<id>` shows lobby; two phones join different teams.
2. Import/author questions (Jeopardy needs category + points); start Jeopardy -> board appears on TV.
3. Pick a tile, open buzzers; both phones tap: one BUZZED, the other LOCKED OUT; TV banner matches.
4. Mark correct -> score +points once; retry/double click no double score; undo reverses once.
5. Wrong -> "Next team's attempt" lets the other team buzz; the first cannot.
6. Declare comeback before picking a question (later half, behind enough).
7. Refresh TV/host/phones mid-round: state, score, tile status recover. Toggle airplane mode on a phone: RECONNECTING.
8. Finish match -> winner screen. As an anonymous phone, confirm /host shows login and private bank is unreadable.
