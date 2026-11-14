import type { ScoreEvent, TeamId } from '../shared/types';
import { requireHost } from '../firebase/auth';
import { key, type SessionRecord } from './model';
import { mutateSession } from './session';
export interface ScoreAction { id: string; teamId: TeamId; reason: 'correct' | 'incorrect' | 'manual' | 'undo'; delta?: number; reversesEventId?: string; points?: number; manualAward?: boolean }
// Pure reducer is exported for tests; only mutateSession persists it, behind host rules.
export function applyScore(record: SessionRecord, action: ScoreAction, hostUid: string, now: number) {
  const s = record.state, c = record.control;
  key(action.id); if (action.teamId !== 'A' && action.teamId !== 'B') throw new Error('Invalid team');
  if (s.scoreEvents[action.id]) return; // stable keys survive reconnect/retry
  const event: ScoreEvent = { id: action.id, roundId: s.currentRoundId ?? 'manual', teamId: action.teamId, reason: action.reason, basePoints: 0, multiplier: 1, delta: 0, createdAt: now, createdBy: hostUid };
  if (action.reason === 'manual') {
    if (!Number.isSafeInteger(action.delta) || Math.abs(action.delta!) > 100000) throw new Error('Invalid adjustment');
    event.delta = action.delta!;
  } else if (action.reason === 'undo') {
    const original = s.scoreEvents[key(action.reversesEventId ?? '')];
    c.undone ??= {};
    if (!original || original.reason === 'undo' || c.undone[original.id] || original.teamId !== action.teamId) throw new Error('Cannot undo event');
    event.roundId = original.roundId;
    if (original.questionInstanceId) event.questionInstanceId = original.questionInstanceId;
    c.undone[original.id] = true; event.delta = -original.delta; event.reversesEventId = original.id;
  } else {
    const q = s.publicQuestion, instance = s.currentQuestionInstanceId;
    const turn = s.rounds[s.currentRoundId ?? '']?.gameType === 'jeopardy' ? c.jeopardy?.turn : undefined; // turn-based, no buzzer
    if (!q || !instance || !(turn ? ['question', 'locked', 'buzzing', 'revealed'] : ['buzzing', 'locked', 'revealed']).includes(s.phase) || s.completedQuestionIds[q.id]) throw new Error('No scorable question');
    if (!q.eligibleTeams.includes(action.teamId)) throw new Error('Team is not eligible');
    const winner = record.buzzers?.[instance]?.winner;
    const passed = c.passedTo === action.teamId;
    if (turn) { if (!action.manualAward && action.teamId !== (c.passedTo ?? turn)) throw new Error('It is not that team’s turn'); }
    else {
      if (!action.manualAward && !passed && winner?.teamId !== action.teamId) throw new Error('Team did not win buzzer');
      if (c.passedTo && !passed && !action.manualAward) throw new Error('Question was passed to the other team');
    }
    if (action.points !== undefined && (!Number.isSafeInteger(action.points) || action.points < 0 || action.points > 100000)) throw new Error('Invalid points');
    c.outcomes ??= {};
    const outcomeKey = `${q.id}:${action.teamId}`;
    if (c.outcomes[outcomeKey]) throw new Error('Team already scored this question');
    c.outcomes[outcomeKey] = action.id;
    event.questionInstanceId = instance; event.basePoints = q.basePoints;
    const comeback = c.comebackTeam === action.teamId;
    if (comeback && c.dailyDouble) throw new Error('Cannot stack bonuses');
    if (action.reason === 'correct') {
      event.multiplier = c.dailyDouble || comeback ? 2 : 1;
      event.delta = q.basePoints + (comeback ? Math.min(q.basePoints, c.comebackPolicy.maxExtra) : c.dailyDouble ? q.basePoints : 0);
      if (action.points !== undefined) { event.delta = action.points; event.multiplier = q.basePoints ? action.points / q.basePoints : 1; }
      s.completedQuestionIds[q.id] = true; s.phase = 'scored'; delete c.passedTo;
    } else {
      // No penalties: a wrong answer scores nothing and passes the question to the other team once.
      event.delta = 0; s.phase = 'locked';
      c.attemptedTeams ??= {}; c.attemptedTeams[action.teamId] = true;
      const other: TeamId = action.teamId === 'A' ? 'B' : 'A';
      if (!comeback && !c.attemptedTeams[other] && q.eligibleTeams.includes(other) && !c.outcomes[`${q.id}:${other}`]) c.passedTo = other;
      else { s.completedQuestionIds[q.id] = true; s.phase = 'scored'; delete c.passedTo; }
    }
    if (comeback) s.comebackUsed[action.teamId] = true;
    if (s.phase === 'scored') delete c.comebackTeam;
  }
  if (!Number.isSafeInteger(s.teams[action.teamId].score + event.delta)) throw new Error('Score exceeds safe range');
  s.teams[action.teamId].score += event.delta; s.scoreEvents[action.id] = event;
}
export async function score(session: string, action: ScoreAction) {
  const uid = await requireHost(); return mutateSession(session, record => applyScore(record, action, uid, Date.now()));
}
