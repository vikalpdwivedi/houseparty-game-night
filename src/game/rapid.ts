import { onValue, ref } from 'firebase/database';
import type { TeamId } from '../shared/types';
import { getFirebaseClients } from '../firebase/client';
import { requireHost } from '../firebase/auth';
import { type RapidState, type SessionRecord } from './model';
import { applyScore } from './scoring';
import { mutateSession } from './session';

const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');
export const DEFAULT_RAPID = { seconds: 90, perCorrect: 100 };

function rapidOf(r: SessionRecord): RapidState {
  const id = r.state.currentRoundId;
  if (!id || r.state.rounds[id]?.gameType !== 'rapid') throw new Error('Rapid Fire is not the current game');
  const all = r.control.rapid ??= {};
  return all[id] ??= { ...DEFAULT_RAPID, first: 'A', current: 'A', status: 'ready', teams: { A: { correct: 0, wrong: 0 }, B: { correct: 0, wrong: 0 } } };
}
const int = (v: unknown, min: number, max: number, what: string) => { if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw new Error(`Invalid ${what}`); return v as number; };

/** Only before anyone has played. Same window and points for both teams. */
export function applyRapidSetup(r: SessionRecord, o: { seconds: number; perCorrect: number; first: TeamId }) {
  const s = rapidOf(r);
  if (s.status !== 'ready' || s.teams.A.done || s.teams.B.done) throw new Error('Rapid Fire already started');
  if (o.first !== 'A' && o.first !== 'B') throw new Error('Invalid team');
  s.seconds = int(o.seconds, 10, 600, 'time'); s.perCorrect = int(o.perCorrect, 0, 10000, 'points per answer'); s.first = o.first; s.current = o.first;
}
export function applyRapidStart(r: SessionRecord, now: number) {
  const s = rapidOf(r);
  if (s.status !== 'ready' || !s.current) throw new Error('Not ready to start');
  s.status = 'running'; s.endsAt = now + s.seconds * 1000; delete s.remainingMs; r.state.screenId = 'game';
}
export function applyRapidPause(r: SessionRecord, now: number) {
  const s = rapidOf(r); if (s.status !== 'running') throw new Error('Timer is not running');
  s.status = 'paused'; s.remainingMs = Math.max(0, (s.endsAt ?? now) - now); delete s.endsAt;
}
export function applyRapidResume(r: SessionRecord, now: number) {
  const s = rapidOf(r); if (s.status !== 'paused') throw new Error('Timer is not paused');
  s.status = 'running'; s.endsAt = now + (s.remainingMs ?? 0); delete s.remainingMs;
}
/** +1 / −1 on the current team's correct or wrong tally (−1 fixes a mis-tap). */
export function applyRapidTap(r: SessionRecord, kind: 'correct' | 'wrong', delta: 1 | -1) {
  const s = rapidOf(r); if (!['running', 'paused'].includes(s.status) || !s.current) throw new Error('Nobody is playing right now');
  const t = s.teams[s.current]; t[kind] = Math.max(0, t[kind] + delta);
}
/** Ends the current team's turn, books their points once (idempotent), and hands over to the other team. */
export function applyRapidFinishTurn(r: SessionRecord, points: number, hostUid: string, now: number) {
  const s = rapidOf(r), team = s.current;
  if (!team || !['running', 'paused'].includes(s.status)) throw new Error('No turn to finish');
  int(points, 0, 100000, 'points');
  applyScore(r, { id: `rapid:${r.state.currentRoundId}:${team}`, teamId: team, reason: 'manual', delta: points }, hostUid, now);
  s.teams[team].points = points; s.teams[team].done = true;
  delete s.endsAt; delete s.remainingMs;
  if (s.teams[other(team)].done) { s.status = 'finished'; s.current = null; } else { s.status = 'ready'; s.current = other(team); }
}

/** Firebase server clock, so the TV and Sejal's phone agree on the countdown. */
export async function serverNow() {
  // .info paths can only be subscribed to, not read with get().
  const off = await new Promise<number>(resolve => {
    onValue(ref(getFirebaseClients().db, '.info/serverTimeOffset'), s => resolve(Number(s.val()) || 0), () => resolve(0), { onlyOnce: true });
  });
  return Date.now() + off;
}
export const rapidSetup = (sid: string, o: Parameters<typeof applyRapidSetup>[1]) => mutateSession(sid, r => applyRapidSetup(r, o));
export async function rapidStart(sid: string) { const now = await serverNow(); return mutateSession(sid, r => applyRapidStart(r, now)); }
export async function rapidPause(sid: string) { const now = await serverNow(); return mutateSession(sid, r => applyRapidPause(r, now)); }
export async function rapidResume(sid: string) { const now = await serverNow(); return mutateSession(sid, r => applyRapidResume(r, now)); }
export const rapidTap = (sid: string, kind: 'correct' | 'wrong', delta: 1 | -1 = 1) => mutateSession(sid, r => applyRapidTap(r, kind, delta));
export async function rapidFinishTurn(sid: string, points: number) { const uid = await requireHost(); return mutateSession(sid, r => applyRapidFinishTurn(r, points, uid, Date.now())); }
