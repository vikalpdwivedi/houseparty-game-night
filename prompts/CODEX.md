# Codex launch settings

**Initial model:** GPT-6.1 Sol (`gpt-6.1-sol`) — **Low reasoning effort**. Select the model and effort in the Codex interface before pasting or running this prompt. The prompt itself does not change your selected model.

**Only for tricky Firebase security, concurrent buzzer races or repeated failing tests:** increase the same model to **Medium** until solved, then revert to Low.

**Cheaper, narrowly scoped follow-ups:** GPT-6 Luna (`gpt-6-luna`) — **Low**, or Medium if a small fix needs reasoning. Don't use Luna Low for the entire initial backend implementation. Avoid Astra, High/Extra High reasoning and extra subagents. If your Codex account doesn't offer these models, use the closest available efficient coding model.

**Usage policy:** Work in short, demonstrably working milestones, run focused tests before expensive suites, keep summaries brief, don't repeatedly re-read the repo, and do not spawn subagents.

---

You are Codex implementing the **backend/game-engine half** of the House Party Game Night starter repository. Deadline is tomorrow. Work fast, keep architecture minimal, test the sensitive paths. Read `docs/ARCHITECTURE.md`, `src/shared/types.ts`, `src/shared/gameRegistry.ts`, and `README.md` FIRST.

Use your **standard efficient model/Low effort**, without spawning subagents. Work in `feat/game-engine` branch or dedicated worktree. Scope ownership: `src/firebase/**`, `src/game/**`, `database.rules.json`, tests, setup docs. Avoid editing UI files or shared types. If the contract is inadequate, document proposed changes for a coordinated merge rather than silently breaking it.

Implement:
1. Firebase Anonymous player auth and Email/Password Sejal host auth. Host allowlist by UID, manual bootstrap doc. No public ability to claim host.
2. RTDB security rules DENY by default; host-only private questions and answer keys; only active revealed question on public state. Player roster writes restricted to own UID and valid team; buzzer writes validate membership, round, question, phase.
3. Persistent session loading and subscriptions; create session, team joins, game and question progression, reveal; use unique round instance IDs and questionInstanceIds.
4. Server-committed first-wins buzzer using `runTransaction` plus rules. No client timestamps as arbiter; handle pending/rejection/reset/second attempt.
5. Central scoring service with idempotent score event log, correct/incorrect, manual adjustment, undo; configurable comeback eligibility and capped reward; no Daily Double stacking.
6. Sejal question manager service (CRUD + CSV/JSON import validation) that prevents future/unrevealed prompts or answers leaking to public clients.
7. Integration tests, ideally Firebase Emulator, including two concurrent buzzes, unauthorized scoring/reads, duplicate event, refresh/recovery.

Coordinate API exports via a new `src/game/README.md` for Claude. Document precise Firebase Console + CLI configuration and how to seed `/hostAllowlist/<uid>: true`. Run checks locally where possible; disclose unverified items. The starter UI is mock-only, so don't claim real multiplayer works until integrated and tested.
