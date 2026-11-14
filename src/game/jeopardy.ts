import { ref, remove, set } from 'firebase/database';
import type { TeamId } from '../shared/types';
import { getFirebaseClients } from '../firebase/client';
import { requireHost } from '../firebase/auth';
import { key, type SessionRecord } from './model';
import { loadQuestion, type PrivateQuestion } from './questions';
import { applyScore, type ScoreAction } from './scoring';
import { loadSession, mutateSession } from './session';

const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');

/** Marks the team whose turn it is (or the pass-over team) correct/incorrect. Reveals the answer once the tile is settled and logs who won what for the board. */
export function applyJeopardyJudge(r: SessionRecord, q: PrivateQuestion, action: ScoreAction, hostUid: string, now: number) {
  if (r.state.publicQuestion?.id !== q.id) throw new Error('Question changed; try again');
  applyScore(r, action, hostUid, now);
  const event = r.state.scoreEvents[action.id], j = r.control.jeopardy ??= {};
  j.results ??= {}; const tile = j.results[q.id] ??= {};
  tile[action.teamId] = action.reason === 'correct' ? event.delta : 0;
  if (r.state.phase === 'scored') r.state.revealedAnswer = q.answer; // correct, or both teams missed
}
/** Reveals hint number `index` (0-based). Idempotent: repeating an already-shown hint is a no-op. */
export function applyRevealHint(r: SessionRecord, q: PrivateQuestion, index: number) {
  const j = r.control.jeopardy;
  if (!j || r.state.publicQuestion?.id !== q.id || !['question', 'locked'].includes(r.state.phase)) throw new Error('No open hint question');
  const hints = j.hints ??= [];
  if (index < hints.length) return;
  if (index !== hints.length || !q.hints?.[index]) throw new Error('No more hints');
  hints.push(q.hints[index]);
}
/** Closes a settled tile and hands the pick to the other team. */
export function applyBackToBoard(r: SessionRecord) {
  if (r.state.phase !== 'scored' || !r.state.publicQuestion) throw new Error('Finish the question first');
  const j = r.control.jeopardy ??= {};
  j.picker = other(j.turn ?? j.picker ?? 'A'); delete j.turn; delete j.hints; delete j.hintTotal;
  r.state.publicQuestion = null; r.state.currentQuestionInstanceId = null; r.state.phase = 'idle'; delete r.state.revealedAnswer;
  delete r.control.passedTo; delete r.control.attemptedTeams;
}
export function applySetPicker(r: SessionRecord, team: TeamId) {
  if (r.state.phase === 'question' || r.state.phase === 'locked') throw new Error('Finish the open question first');
  (r.control.jeopardy ??= {}).picker = team;
}

export async function judgeJeopardy(session: string, action: ScoreAction) {
  const uid = await requireHost(); const open = (await loadSession(session))?.state.publicQuestion; if (!open) throw new Error('No question');
  const q = await loadQuestion(session, open.id);
  return mutateSession(session, r => applyJeopardyJudge(r, q, action, uid, Date.now()));
}
export async function revealHint(session: string) {
  const rec = await loadSession(session), open = rec?.state.publicQuestion; if (!open) throw new Error('No question');
  const q = await loadQuestion(session, open.id), index = rec!.control.jeopardy?.hints?.length ?? 0;
  return mutateSession(session, r => applyRevealHint(r, q, index));
}
export function backToBoard(session: string) { return mutateSession(session, applyBackToBoard); }
export function setPicker(session: string, team: TeamId) { return mutateSession(session, r => applySetPicker(r, team)); }

// ---- Board column names: host-only, so columns without questions yet keep their names ----
export const JEOPARDY_COLUMNS = 5;
export const jeopardyColumnsKey = (roundId: string) => `jcols_${key(roundId)}`;
export function savedColumnNames(bank: Record<string, unknown>, roundId: string): string[] {
  const names = (bank[jeopardyColumnsKey(roundId)] as { names?: unknown } | undefined)?.names;
  return Array.from({ length: JEOPARDY_COLUMNS }, (_, i) => (Array.isArray(names) && typeof names[i] === 'string' ? names[i] : ''));
}
/** Saved names win; a column the host has typed but not saved yet keeps what they typed. */
export const mergeColumnNames = (saved: string[], local: string[]) => saved.map((s, i) => s || local[i] || '');
export async function saveJeopardyColumns(session: string, roundId: string, names: string[]) {
  await requireHost();
  const clean = Array.from({ length: JEOPARDY_COLUMNS }, (_, i) => (names[i] ?? '').trim().slice(0, 40));
  const target = ref(getFirebaseClients().db, `privateQuestions/${key(session)}/${jeopardyColumnsKey(roundId)}`);
  return clean.some(Boolean) ? set(target, { names: clean }) : remove(target);
}
