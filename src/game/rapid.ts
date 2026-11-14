import { onValue, ref, remove, set } from 'firebase/database';
import type { TeamId } from '../shared/types';
import { getFirebaseClients } from '../firebase/client';
import { requireHost } from '../firebase/auth';
import { key, type RapidState, type SessionRecord } from './model';
import { applyScore } from './scoring';
import { mutateSession } from './session';

const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');
export const DEFAULT_RAPID = { seconds: 90, perCorrect: 100 };

function rapidOf(r: SessionRecord): RapidState {
  const id = r.state.currentRoundId;
  if (!id || r.state.rounds[id]?.gameType !== 'rapid') throw new Error('Rapid Fire is not the current game');
  const all = r.control.rapid ??= {};
  return all[id] ??= { ...DEFAULT_RAPID, first: 'A', current: 'A', cursor: 0, total: 0, status: 'ready', teams: { A: { correct: 0, wrong: 0 }, B: { correct: 0, wrong: 0 } } };
}
const int = (v: unknown, min: number, max: number, what: string) => { if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw new Error(`Invalid ${what}`); return v as number; };

/** Only before anyone has played. Same window and points for both teams. */
export function applyRapidSetup(r: SessionRecord, o: { seconds: number; perCorrect: number; first: TeamId }) {
  const s = rapidOf(r);
  if (s.status !== 'ready' || s.teams.A.done || s.teams.B.done) throw new Error('Rapid Fire already started');
  if (o.first !== 'A' && o.first !== 'B') throw new Error('Invalid team');
  s.seconds = int(o.seconds, 10, 600, 'time'); s.perCorrect = int(o.perCorrect, 0, 10000, 'points per answer'); s.first = o.first; s.current = o.first;
}
export function applyRapidStart(r: SessionRecord, now: number, info: { total: number; prompt?: string } = { total: 0 }) {
  const s = rapidOf(r);
  if (s.status !== 'ready' || !s.current) throw new Error('Not ready to start');
  s.total = info.total; if (info.prompt) s.prompt = info.prompt; else delete s.prompt;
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
/** Marks the question on screen and moves to the next one. `expectedCursor` makes double-taps harmless. */
export function applyRapidMark(r: SessionRecord, kind: 'correct' | 'wrong' | 'skip', expectedCursor: number, nextPrompt?: string) {
  const s = rapidOf(r); if (!['running', 'paused'].includes(s.status) || !s.current) throw new Error('Nobody is playing right now');
  if (s.cursor !== expectedCursor) throw new Error('Question already marked');
  const t = s.teams[s.current]; if (kind !== 'skip') t[kind] += 1;
  (t.log ??= []).push(`${s.cursor}:${kind[0]}`);
  s.cursor += 1; if (nextPrompt) s.prompt = nextPrompt.slice(0, 600); else delete s.prompt;
}
/** Takes back the last mark of the team that is playing and shows that question again. */
export function applyRapidUndo(r: SessionRecord, restoredPrompt?: string) {
  const s = rapidOf(r); if (!['running', 'paused'].includes(s.status) || !s.current) throw new Error('Nobody is playing right now');
  const t = s.teams[s.current], last = t.log?.pop(); if (!last) throw new Error('Nothing to undo');
  const [idx, kind] = last.split(':'); s.cursor = Number(idx);
  if (kind === 'c') t.correct = Math.max(0, t.correct - 1); else if (kind === 'w') t.wrong = Math.max(0, t.wrong - 1);
  if (restoredPrompt) s.prompt = restoredPrompt.slice(0, 600); else delete s.prompt;
}
/** Ends the current team's turn, books their points once (idempotent), and hands over to the other team. */
export function applyRapidFinishTurn(r: SessionRecord, points: number, hostUid: string, now: number) {
  const s = rapidOf(r), team = s.current;
  if (!team || !['running', 'paused'].includes(s.status)) throw new Error('No turn to finish');
  int(points, 0, 100000, 'points');
  applyScore(r, { id: `rapid:${r.state.currentRoundId}:${team}`, teamId: team, reason: 'manual', delta: points }, hostUid, now);
  s.teams[team].points = points; s.teams[team].done = true;
  delete s.endsAt; delete s.remainingMs; delete s.prompt;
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
export async function rapidStart(sid: string, info?: { total: number; prompt?: string }) { const now = await serverNow(); return mutateSession(sid, r => applyRapidStart(r, now, info)); }
export async function rapidPause(sid: string) { const now = await serverNow(); return mutateSession(sid, r => applyRapidPause(r, now)); }
export async function rapidResume(sid: string) { const now = await serverNow(); return mutateSession(sid, r => applyRapidResume(r, now)); }
export const rapidMark = (sid: string, kind: 'correct' | 'wrong' | 'skip', expectedCursor: number, nextPrompt?: string) => mutateSession(sid, r => applyRapidMark(r, kind, expectedCursor, nextPrompt));
export const rapidUndo = (sid: string, restoredPrompt?: string) => mutateSession(sid, r => applyRapidUndo(r, restoredPrompt));
export async function rapidFinishTurn(sid: string, points: number) { const uid = await requireHost(); return mutateSession(sid, r => applyRapidFinishTurn(r, points, uid, Date.now())); }

// ---- Question bank: one host-only document per Rapid Fire round (never in public session state) ----
export interface RapidItem { q: string; a: string }
export const MAX_RAPID_ITEMS = 500;
export const rapidBankKey = (roundId: string) => `rapid_${key(roundId)}`;
export function rapidItems(bank: Record<string, unknown>, roundId: string): RapidItem[] {
  const items = (bank[rapidBankKey(roundId)] as { items?: RapidItem[] } | undefined)?.items;
  return Array.isArray(items) ? items.filter(x => x && typeof x.q === 'string') : [];
}
/** Reads a pasted Google Sheets/Excel selection (tabs) or a CSV export (commas). Column 1 = question, column 2 = answer; a header row is optional. */
export function parseRapidSheet(source: string): RapidItem[] {
  source = source.replace(/^\uFEFF/, '');
  const first = source.split(/\r?\n/).find(l => l.trim()) ?? '';
  const delim = first.includes('\t') ? '\t' : ',';
  const table: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') { if (quoted && source[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (!quoted && (c === delim || c === '\n' || c === '\r')) {
      row.push(cell); cell = '';
      if (c !== delim) { if (c === '\r' && source[i + 1] === '\n') i++; if (row.some(x => x.trim())) table.push(row); row = []; }
    } else cell += c;
  }
  if (quoted) throw new Error('A quote was never closed — check the spreadsheet.');
  row.push(cell); if (row.some(x => x.trim())) table.push(row);
  if (table.length && /^\s*question/i.test(table[0][0])) table.shift();
  if (!table.length) throw new Error('No questions found. Put the question in column 1 and the answer in column 2.');
  if (table.length > MAX_RAPID_ITEMS) throw new Error(`Too many rows (max ${MAX_RAPID_ITEMS}).`);
  return table.map((r, i) => {
    const q = (r[0] ?? '').trim(), a = (r[1] ?? '').trim();
    if (!q || !a) throw new Error(`Row ${i + 1}: needs both a question (column 1) and an answer (column 2).`);
    if (q.length > 500 || a.length > 500) throw new Error(`Row ${i + 1} is too long (500 characters max).`);
    return { q, a };
  });
}
export async function saveRapidBank(session: string, roundId: string, items: RapidItem[]) {
  await requireHost();
  if (items.length > MAX_RAPID_ITEMS) throw new Error('Too many questions');
  const target = ref(getFirebaseClients().db, `privateQuestions/${key(session)}/${rapidBankKey(roundId)}`);
  return items.length ? set(target, { items }) : remove(target);
}
