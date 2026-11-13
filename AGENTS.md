# Shared agent instructions

- Read `docs/ARCHITECTURE.md` and `src/shared/types.ts` before coding.
- This is a party game needed on November 14, 2026. Working functionality over speculative abstractions.
- Project uses React, TypeScript, Vite, Firebase Authentication, Realtime Database, and classic Hosting on Spark. No backend server/Cloud Functions/paid services.
- Work in your OWN branch or worktree; do not overwrite the other agent's changes.
- `src/shared/types.ts` and `src/shared/gameRegistry.ts` are the frozen cross-agent contract; coordinate changes rather than editing unilaterally.
- Codex owns Firebase/backend game engine and RTDB rules. Claude owns screens/components and CSS.
- No secret question bank or real answers in repository, public frontend bundles, or public Realtime Database paths. Sejal will author real questions later.
- Protect host controls and question authoring by Firebase Auth and security rules, never by hiding a browser button.
- Tests for buzz race, idempotent scoring, permissions, and state recovery are necessary before calling multiplayer finished.
- Do not report deployment/test success without executing and observing it.
