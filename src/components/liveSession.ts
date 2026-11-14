/** Live session bindings: RTDB subscriptions -> view model used by TV/host/phone screens. No mock state. */
import { useEffect, useState } from 'react';
import { goOffline, goOnline, onValue, ref } from 'firebase/database';
import { getFirebaseClients } from '../firebase/client';
import { canUseComeback, mutateSession, subscribeSession, type SessionRecord } from '../game';
import { portraitPath } from './visualState';
import type { BuzzerResult, HostPersona, MatchState, TeamId } from '../shared/types';

export interface BoardTile { id: string; category: string; points: number; col?: number }
export interface UiSession {
  record: SessionRecord;
  match: MatchState;
  hosts: HostPersona[];
  buzz: { open: boolean; winner: BuzzerResult | null };
  board: { categories: string[]; points: number[]; tiles: BoardTile[] };
}

/** Public placeholder caricatures (images only; swap files in public/hosts). */
const TEAM_OF: Record<string, TeamId | undefined> = { vikalp: 'A', nikhil: 'A', dakshita: 'B', harshal: 'B' }; // sejal is the permanent host
export const HOST_PERSONAS: HostPersona[] = ['vikalp', 'nikhil', 'dakshita', 'harshal', 'sejal'].map(id => ({
  id, displayName: id[0].toUpperCase() + id.slice(1), imagePath: portraitPath(id),
  ...(TEAM_OF[id] ? { teamId: TEAM_OF[id] } : {}),
}));

/** Jeopardy board metadata (id/category/points only, never prompts or answers) lives in the round's public config. */
export function boardOf(match: MatchState, roundId: string | null): UiSession['board'] {
  const raw = roundId ? match.rounds[roundId]?.config?.tiles : undefined;
  const tiles: BoardTile[] = Array.isArray(raw) ? (raw as BoardTile[]).filter(t => t && t.id) : raw && typeof raw === 'object' ? Object.values(raw as Record<string, BoardTile>) : [];
  const categories = [...new Set([...tiles].sort((a, b) => (a.col ?? 99) - (b.col ?? 99)).map(t => t.category))];
  const points = [...new Set(tiles.map(t => t.points))].sort((a, b) => a - b);
  return { categories, points, tiles };
}

export function toUi(record: SessionRecord): UiSession {
  const m = record.state, instance = m.currentQuestionInstanceId;
  const winner = (instance && record.buzzers?.[instance]?.winner) || null;
  return { record, match: m, hosts: HOST_PERSONAS, buzz: { open: m.phase === 'buzzing' && !winner, winner }, board: boardOf(m, m.currentRoundId) };
}

export type Conn = 'connecting' | 'live' | 'offline';
/** state: undefined = loading, null = no such session. */
export function useLiveSession(sessionId: string) {
  const [state, setState] = useState<UiSession | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [conn, setConn] = useState<Conn>('connecting');
  useEffect(() => {
    let off: (() => void) | undefined, offConn: (() => void) | undefined;
    try {
      const { db } = getFirebaseClients();
      offConn = onValue(ref(db, '.info/connected'), s => setConn(s.val() ? 'live' : 'offline'));
      off = subscribeSession(sessionId, rec => { setError(null); setState(rec ? toUi(rec) : null); }, e => setError(e.message));
    } catch (e) { setError((e as Error).message); }
    // Phones suspend sockets when the browser is backgrounded (e.g. while picking a photo). On return, force a reconnect if still down.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(timer);
      timer = setTimeout(() => { try { const { db } = getFirebaseClients(); goOffline(db); goOnline(db); } catch { /* config error already surfaced */ } }, 2000);
      try { onValue(ref(getFirebaseClients().db, '.info/connected'), s => { if (s.val()) clearTimeout(timer); }, { onlyOnce: true }); } catch { /* ignore */ }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => { off?.(); offConn?.(); clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [sessionId]);
  return { state, error, conn };
}

/** Publishes board metadata only. Call from host route with tiles derived from the private bank. */
export function publishBoard(sessionId: string, roundId: string, tiles: BoardTile[]) {
  const safe = tiles.map(t => ({ id: t.id, category: t.category, points: t.points, ...(t.col === undefined ? {} : { col: t.col }) }));
  return mutateSession(sessionId, r => { const round = r.state.rounds[roundId]; if (!round) throw new Error('Unknown round'); round.config = { tiles: safe }; });
}

export { canUseComeback };
