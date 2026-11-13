# Claude Code launch settings

**Initial model:** Claude Sonnet 5.5 (`claude-sonnet-5-5`) — **Low effort**, selected in Claude Code before running this prompt. If a specific multistep UI integration task is failing or being skipped, temporarily increase to Medium.

**For small later changes:** Claude Haiku 5.5 (`claude-haiku-5-5`) — **Medium effort** for CSS, spacing, small components and copy; Low for very simple edits. Avoid a long whole-app autonomous run on Haiku Low.

**To select in Claude Code:** `/model sonnet` then `/effort low` (or launch with `claude --model sonnet --effort low`). To switch for a small follow-up: `/model haiku` and `/effort medium`. Check `/model` to confirm what your provider offers. The text of the prompt does not automatically select a model.

**Usage policy:** No Opus, Fable, Ultracode, ultrathink or parallel subagents. Work incrementally, run targeted build checks and avoid unnecessary redesigns or large refactors.

---

You are Claude Code implementing the **frontend/UI half** of House Party Game Night. Deadline tomorrow: prioritize a delightful, WORKING game experience. Read `docs/ARCHITECTURE.md`, `src/shared/types.ts`, `src/shared/gameRegistry.ts`, and `README.md` FIRST.

Use **Sonnet default/Low effort**, do not spawn subagents. Work in `feat/game-ui` branch or dedicated worktree. Scope ownership: `src/App.tsx`, `src/screens/**`, `src/components/**`, and `src/styles.css` (or styles alongside components). Don't modify Firebase services, DB rules, score algorithms, or shared types; use a mock adapter initially and later consume Codex service exports.

Build polished original TV-first presentation: dark vibrant game-night palette, readable typography at 16:9 on a TV, responsive player phone UI, large accessible buzzer, lively but lightweight CSS animations; no paid assets or UI libraries required. Avoid random illustrative stock images. Real five caricature images arrive later; use clearly labeled placeholders from `public/hosts/`.

Screens to implement:
1. Welcome: five caricature placeholders, "Welcome to Game Night", intro and transition.
2. Lobby + team reveal with team names/member list and QR area (generate QR locally if easy, otherwise dedicated join URL fallback).
3. TV question slide with featured host portrait, category/points, open/closed buzzers, and winner highlight.
4. Jeopardy board (configurable category/points grid; completed tiles visibly disabled).
5. Flags and Know Your Hosts variants, via reusable module registry/renderers; playlist/round transitions.
6. Sejal's host controller: next/back, choose game, open/close/reset buzzer, reveal, mark correct/wrong, undo, edit rosters, configure comeback. Provide a private question editor UI based on service placeholders.
7. Team mobile join and full-screen buzzer with pending/buzzed/locked states, connection status.
8. Final winner reveal and scoreboard with celebration animation.

Mock data is temporary; avoid shipping question/answer content in public JS. Use `MOCK_SESSION` only for initial styling, and design components to subscribe to Codex's session service later. Do NOT imply host-only content is secure because it is visually hidden: security must come from Codex rules.

Deliver a buildable app, short UI handoff notes, and a smoke-test checklist. Focus on the core interactions, not enormous abstraction frameworks.
