# Mechanics validation — November 13, 2026

## Integration handoff

Hosting preflight is on `codex/hosting-deploy` at `c50fdfd`, based on
`feat/integration` (`857ea6a`). Merge that branch into `feat/integration` first.
`codex/mechanics-regressions` starts from that hosting commit; merge it next.
UI work should use the resulting integration head. Frozen shared contracts and UI
source are unchanged by these branches. No deployment is included.

A concurrent branch switch in the original shared checkout caused the first copy
of the hosting commit (`9364461`) to land on `feat/ui-polish`; it contains the same
hosting changes. Preserve that branch's UI work. Git should reconcile identical
hosting changes when the branches are merged. Remaining mechanics work uses an
isolated worktree at `/private/tmp/houseparty-mechanics`.

## Observed validation

- `npm run test:emulator`: 15 passed, zero skipped, against `demo-houseparty` only.
- `npm run build`: passed with dummy Firebase build environment values. Existing
  chunk-size and mixed static/dynamic Firebase import warnings remain.
- Preflight regression rejects missing variables, emulator=true, and an omitted
  emulator flag; errors do not expose the dummy credential sentinel.
- Four dummy categories with 100/200/300/400 questions: exact scoring, public
  category projection, no answer projection, completed selection rejection, and
  disabled rendered board tiles. TV board buttons are disabled.
- Central totals, ledger, and completed IDs persist across trivia, Jeopardy,
  flags, a second Jeopardy instance, return navigation, and serialization.
- Comeback: later-half restriction, 300 minimum and 30% boundary, disabled policy,
  once per match, declaration before selection, exclusive eligible team,
  +300 maximum extra reward, normal incorrect penalty (or explicit no-penalty),
  consumed incorrect attempt, and no Daily Double stacking. Ordinary Daily Double
  doubles the base without consuming a card.
- Emulator fresh-client reads preserve score, completed questions, card usage,
  and compensating undo events. Repeated score and undo IDs have no extra effect.
- Existing emulator permission, simultaneous buzzer race, stale buzzer, roster,
  and closed-phase checks pass.

## Fixes and behavior

Undo after navigation now records the original event's round and question
instance. Undo remains a score compensation: it does not reopen a question or
refund a card. Replaying the original action ID after undo does not award again.

Rejected transitions are caught inside the Firebase transaction callback, abort
the transaction, then reject the service promise. Previously a rejection on an
asynchronous retry could escape the callback and leave the promise pending.
The emulator verifies rejecting a completed tile without changing its score.

Tests share the same round/selection/card transitions as production transactions.
Rendered board verification uses server-rendered markup; this run does not claim
a new real-phone or interactive browser playthrough. Production TESTPARTY and
private question data were neither read nor changed by these mechanics tests.
No credentials or `.env.local` are included.
