import { get, onValue, ref, remove, runTransaction, serverTimestamp, set, type DatabaseReference } from 'firebase/database';
import type { GameRound, MatchState, ScreenId, TeamId } from '../shared/types';
import { GAME_REGISTRY } from '../shared/gameRegistry';
import { getFirebaseClients } from '../firebase/client';
import { requireHost, signInPlayer } from '../firebase/auth';
import { canUseComeback, DEFAULT_COMEBACK, key, normalize, type ComebackPolicy, type SessionRecord } from './model';
import { loadQuestion, publicQuestion, type PrivateQuestion } from './questions';
/** Game types whose prompt stays hidden (empty in public state) until the host opens the buzzers. */
export const STAGED_REVEAL = new Set(['trivia', 'photo']);
export const DEFAULT_TEAM_NAMES = { A: 'Nikhil & Vikalp', B: 'Harshal & Dakshita' };
export const DEFAULT_TEAM_HOSTS: Record<TeamId, string[]> = { A: ['vikalp', 'nikhil'], B: ['dakshita', 'harshal'] };
export const newId = () => crypto.randomUUID();
export function sessionRef(id: string) { return ref(getFirebaseClients().db, `sessions/${key(id)}`); }
export async function mutateSession(id: string, change: (record: SessionRecord) => void) {
  await requireHost();
  return commitSessionChange(sessionRef(id), change);
}
/** RTDB rules enforce host access; keep rejected transitions out of Firebase retry callbacks. */
export async function commitSessionChange(target: DatabaseReference, change: (record: SessionRecord) => void) {
  let failure: unknown;
  const result = await runTransaction(target, (value: SessionRecord | null) => {
    if (!value) return value;
    try {
      const record = normalize(value); change(record); record.state.version++; record.state.updatedAt = Date.now(); return record;
    } catch (error) { failure = error; return undefined; }
  }, { applyLocally: false });
  if (failure) throw failure;
  if (!result.committed || !result.snapshot.exists()) throw new Error('Session does not exist or update rejected');
  return normalize(result.snapshot.val() as SessionRecord);
}
export async function createSession(id: string, rounds: GameRound[], names: Record<TeamId, string> = DEFAULT_TEAM_NAMES, policy: ComebackPolicy = DEFAULT_COMEBACK) {
  await requireHost();
  if (!rounds.length || new Set(rounds.map(r => r.id)).size !== rounds.length) throw new Error('Round IDs must be unique');
  const publicRounds = rounds.map((r, i) => {
    key(r.id); if (!GAME_REGISTRY[r.gameType] || !r.title.trim()) throw new Error('Invalid round');
    // Config may contain a question bank; it must not be copied to public state.
    return { id: r.id, gameType: r.gameType, title: r.title, order: i, config: {} };
  });
  if (![policy.minimumDeficit, policy.maxExtra, policy.deficitFraction].every(Number.isFinite) || policy.minimumDeficit < 0 || policy.maxExtra < 0 || policy.deficitFraction < 0 || policy.deficitFraction > 1) throw new Error('Invalid comeback policy');
  const state: MatchState = { sessionId: key(id), screenId: 'lobby', phase: 'idle', currentRoundId: null, currentQuestionInstanceId: null, publicQuestion: null,
    teams: { A: { id: 'A', name: names.A, memberIds: [], hostPersonaIds: DEFAULT_TEAM_HOSTS.A, score: 0 }, B: { id: 'B', name: names.B, memberIds: [], hostPersonaIds: DEFAULT_TEAM_HOSTS.B, score: 0 } }, players: {}, roundOrder: publicRounds.map(r => r.id), rounds: Object.fromEntries(publicRounds.map(r => [r.id, r])), completedQuestionIds: {}, scoreEvents: {}, comebackUsed: { A: false, B: false }, version: 1, updatedAt: Date.now() };
  const result = await runTransaction(sessionRef(id), value => value === null ? { state, control: { comebackPolicy: policy } } : undefined, { applyLocally: false });
  if (!result.committed) throw new Error('Session already exists'); return normalize(result.snapshot.val());
}
export async function loadSession(id: string) {
  const snap = await get(sessionRef(id)); return snap.exists() ? normalize(snap.val() as SessionRecord) : null;
}
export function subscribeSession(id: string, next: (record: SessionRecord | null) => void, error: (e: Error) => void) {
  return onValue(sessionRef(id), snap => next(snap.exists() ? normalize(snap.val() as SessionRecord) : null), error);
}
export async function joinTeam(id: string, teamId: TeamId, displayName: string) {
  const user = await signInPlayer();
  if (!displayName.trim() || displayName.trim().length > 40) throw new Error('Use a name of 1–40 characters');
  await set(ref(getFirebaseClients().db, `sessions/${key(id)}/state/players/${user.uid}`), { uid: user.uid, teamId, displayName: displayName.trim(), joinedAt: serverTimestamp() });
  return user.uid;
}
export function setScreen(id: string, screenId: ScreenId) { return mutateSession(id, r => { r.state.screenId = screenId; }); }
export function startRound(id: string, roundId: string) {
  return mutateSession(id, r => applyStartRound(r, roundId));
}
export function declareComeback(id: string, team: TeamId) {
  return mutateSession(id, r => applyDeclareComeback(r, team));
}
export async function showQuestion(id: string, questionId: string, dailyDouble = false) {
  const q = await loadQuestion(id, questionId); const instance = newId();
  // The picture lives outside the session node so phones never download it; the TV matches it to the question id.
  const imageRef = ref(getFirebaseClients().db, `questionImages/${key(id)}`);
  if (q.imageData) await set(imageRef, { questionId: q.id, data: q.imageData }); else await remove(imageRef).catch(() => undefined);
  return mutateSession(id, r => applyShowQuestion(r, q, instance, dailyDouble));
}
export async function openBuzzers(id: string) {
  const pending = (await loadSession(id))?.state.publicQuestion;
  // Staged questions publish their prompt only now, at the moment buzzers open.
  const q = pending && !pending.prompt ? await loadQuestion(id, pending.id) : null;
  return mutateSession(id, r => applyOpenBuzzers(r, q));
}
export function applyOpenBuzzers(r: SessionRecord, q: PrivateQuestion | null = null) {
  if (r.state.phase !== 'question' || !r.state.publicQuestion) throw new Error('No question ready');
  if (q && r.state.publicQuestion.id === q.id) r.state.publicQuestion.prompt = q.prompt;
  else if (!r.state.publicQuestion.prompt) throw new Error('Question changed; try again');
  if (!GAME_REGISTRY[r.state.rounds[r.state.currentRoundId!].gameType].canBuzz) throw new Error('Buzzing disabled');
  r.state.phase = 'buzzing';
}
export function resetBuzzer(id: string, allowPreviousTeams = false) {
  const instance = newId();
  return mutateSession(id, r => {
    if (!r.state.publicQuestion || !['buzzing', 'locked', 'question'].includes(r.state.phase)) throw new Error('No active buzzer');
    const old = r.buzzers?.[r.state.currentQuestionInstanceId ?? '']?.winner;
    r.control.attemptedTeams ??= {}; if (old) r.control.attemptedTeams[old.teamId] = true;
    if (allowPreviousTeams) r.control.attemptedTeams = {};
    r.state.currentQuestionInstanceId = instance; r.state.phase = 'buzzing'; delete r.control.passedTo;
  });
}
export async function revealAnswer(id: string) {
  const record = await loadSession(id); if (!record?.state.publicQuestion) throw new Error('No question');
  const instance = record.state.currentQuestionInstanceId;
  const q = await loadQuestion(id, record.state.publicQuestion.id);
  // Allowed after scoring too, so the host can show the answer once the question is settled.
  return mutateSession(id, r => { if (r.state.currentQuestionInstanceId !== instance) throw new Error('Question changed'); if (r.state.phase !== 'scored') r.state.phase = 'revealed'; r.state.revealedAnswer = q.answer; });
}
export function finishQuestion(id: string) {
  return mutateSession(id, r => {
    if (!r.state.publicQuestion) throw new Error('No question');
    r.state.completedQuestionIds[r.state.publicQuestion.id] = true; r.state.phase = 'scored';
    if (r.control.comebackTeam) r.state.comebackUsed[r.control.comebackTeam] = true;
    delete r.control.comebackTeam; delete r.control.passedTo;
  });
}
export function finishMatch(id: string) {
  return mutateSession(id, r => { r.state.screenId = 'winner'; r.state.phase = 'idle'; r.state.publicQuestion = null; r.state.currentQuestionInstanceId = null; delete r.state.revealedAnswer; delete r.control.comebackTeam; });
}

/** Shared transition used by the transactional service and regression tests. */
export function applyStartRound(r: SessionRecord, roundId: string) {
  if (!r.state.rounds[key(roundId)]) throw new Error('Unknown round');
  r.control.matchStarted = true;
  if (r.control.buzzerTest) r.control.buzzerTest.active = false;
  r.state.currentRoundId = roundId; r.state.screenId = 'round-intro'; r.state.phase = 'idle';
  r.state.publicQuestion = null; r.state.currentQuestionInstanceId = null; delete r.state.revealedAnswer;
  delete r.control.comebackTeam; delete r.control.dailyDouble; delete r.control.attemptedTeams; delete r.control.passedTo;
}

/** Shared transition used by the transactional service and regression tests. */
export function applyDeclareComeback(r: SessionRecord, team: TeamId) {
  const round = r.state.rounds[r.state.currentRoundId ?? ''];
  if (!round || !GAME_REGISTRY[round.gameType].canUseComeback || !['idle', 'scored'].includes(r.state.phase) || r.control.comebackTeam || !canUseComeback(r, team)) throw new Error('Comeback unavailable');
  r.control.comebackTeam = team;
}

/** Shared transition used by the transactional service and regression tests. */
export function applyShowQuestion(r: SessionRecord, q: PrivateQuestion, instance: string, dailyDouble = false) {
  if (!['idle', 'scored'].includes(r.state.phase) || q.roundId !== r.state.currentRoundId || r.state.completedQuestionIds[q.id]) throw new Error('Question unavailable');
  if (dailyDouble && r.control.comebackTeam) throw new Error('Daily Double cannot stack with comeback');
  r.state.publicQuestion = publicQuestion(q);
  if (STAGED_REVEAL.has(r.state.rounds[q.roundId]?.gameType)) r.state.publicQuestion.prompt = '';
  delete r.control.passedTo;
  if (r.control.comebackTeam) r.state.publicQuestion.eligibleTeams = [r.control.comebackTeam];
  r.control.dailyDouble = dailyDouble; r.control.attemptedTeams = {};
  r.state.currentQuestionInstanceId = instance; r.state.phase = 'question'; r.state.screenId = 'game'; delete r.state.revealedAnswer;
  if (r.state.rounds[q.roundId]?.gameType === 'jeopardy') {
    // Turn-based: the picking team answers first. No buzzers.
    const j = r.control.jeopardy ??= {};
    j.picker ??= 'A'; j.turn = j.picker; j.hints = []; j.hintTotal = q.kind === 'hints' ? q.hints?.length ?? 0 : 0;
  }
}
