# UI handoff (feat/game-ui)

## Files (Claude-owned)
- `src/screens/{Welcome,TV,Host,Join}.tsx`, `src/App.tsx`, `src/styles.css`
- `src/components/common.tsx` (portraits, scorebar, join panel, confetti), `src/components/games/index.tsx` (per-gameType renderers + Jeopardy board)
- `src/components/sessionAdapter.ts` — **the integration seam**. `SessionAdapter` interface + `useSession()` hook + a localStorage mock (syncs across tabs). Replace `createMockAdapter` with Codex's services (state = `UiSession`: `MatchState` plus buzz/board/comeback UI fields). Needed from Codex beyond `MatchState`: buzzer winner for current instance, board config, comeback config/armed team, host-only question bank + answer fetch.
- `public/hosts/*.svg` — labeled placeholder caricatures; swap files keeping names.

## Not done / caveats
- QR code: not generated (no dependency); join URL + code shown instead.
- Host sign-in not implemented (needs Codex Auth); host UI is NOT a security boundary.
- Mock bank holds only placeholder text. Mock "answers" live in localStorage, not the bundle's real content.
- Not verified on real devices or in a browser by me; only `npm run build` was run (passed).

## Smoke test (two tabs: `/tv/DEMO123`, `/host/DEMO123`; phones `/join/DEMO123`)
1. Landing "reset demo", open TV + Host + 2 Join tabs.
2. Join tab 1 -> Team A, tab 2 -> Team B; names appear in TV Lobby (Host > Flow > lobby).
3. Flow: welcome -> lobby -> team-reveal -> round-intro; TV transitions.
4. Choose game "Know Your Hosts", pick a question: TV shows portrait, prompt, points, BUZZERS CLOSED.
5. Open buzzers: phones show red BUZZ; press both fast -> exactly one "YOU BUZZED FIRST", other LOCKED OUT; TV highlights winner.
6. Reset & reopen works; Reveal shows answer banner; ✓ team adds points once (repeat click no change); Undo reverts.
7. Jeopardy: board tiles; correct answer disables tile permanently.
8. Flags round shows flag placeholder.
9. Teams tab: move player, rename, manual score, comeback config.
10. Flow > winner: confetti + winner. Refresh each tab: state persists.
11. Narrow the window to 390px (join) and 1920x1080 (TV): no overflow.
