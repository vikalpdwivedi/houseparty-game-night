# House Party Game Night — shared starter

This is a **compilable frontend shell and agent contract**, not a finished realtime game. Initial UI uses DEMO123 mock data and makes no Firebase requests. The two agents must implement the remaining features.

## Run locally

```bash
npm install
npm run dev
```

To configure Firebase, copy `.env.example` to `.env.local` and populate the **Firebase web app config**, including the **Realtime Database URL**. Don't add service-account credentials. Firebase Console must have Realtime Database (locked), Anonymous Auth, and Email/Password Auth enabled. Do not deploy placeholder deny-all rules as though the game were finished.

## Parallel execution

1. Initialize this folder as a private GitHub repo. Commit the starter to `main`. Keep `.env.local` untracked.
2. Read `docs/ARCHITECTURE.md` and `src/shared/types.ts` first.
3. Make `feat/game-engine` and `feat/game-ui` branches or separate git worktrees.
4. Paste `prompts/CODEX.md` into Codex and `prompts/CLAUDE.md` into Claude Code.
5. Each agent edits its assigned files. If a shared type must change, stop and coordinate.
6. Merge early, integrate against Firebase emulator or test room, then deploy.

## Browser routes

- `/tv/:sessionId` — PC/TV display (read-only)
- `/host/:sessionId` — Sejal's authenticated controller and content editor
- `/join/:sessionId` — mobile team signup and buzzer

## Minimum viable integration check

Two phone browsers join different teams. TV displays the same question. Host opens buzzers. Simultaneous phone buzz attempts yield exactly one server-confirmed winner. Correct answer adjusts central score once. Refresh all clients: score, team, round, and used questions survive. Private future questions stay inaccessible from contestant accounts.

## Starter verification

The starter source is prepared as a handoff scaffold. Dependency installation and a complete build could not be run in the artifact environment (package registry timed out). After extracting, run `npm install && npm run build` locally and have the agents resolve any compatibility issues before starting live integration.

## Engine implementation

The `feat/game-engine` branch adds Firebase auth, persisted session/question progression, first-commit buzzer transactions, private authoring/import, idempotent scoring/undo and deny-by-default rules. UI remains the mock shell until integrated. See [engine API handoff](src/game/README.md) and [Firebase setup](docs/FIREBASE_SETUP.md). Run `npm run build` and `npm run test:emulator` after installing dependencies. No production Firebase deployment or two-phone UI verification is implied.
