/**
 * UI-side session adapter. MOCK implementation (localStorage, synced across tabs)
 * so screens can be built/styled before Codex's Firebase services land.
 * Swap `createMockAdapter` for Codex's service exports; keep the `SessionAdapter` shape.
 * NOTE: Nothing here is secure. Host-only actions MUST be enforced by Firebase rules.
 */
import { useEffect, useMemo, useState } from 'react';
import type { BuzzerResult, HostPersona, MatchState, PublicQuestion, ScreenId, ScoreEvent, TeamId } from '../shared/types';
import { MOCK_SESSION } from '../shared/mockSession';

export interface ComebackConfig { minDeficit: number; minPercentBehind: number; maxBonus: number; enabled: boolean }
export interface BoardConfig { categories: string[]; points: number[] }
export interface UiSession {
  match: MatchState;
  hosts: HostPersona[];
  buzz: { open: boolean; winner: BuzzerResult | null };
  board: BoardConfig;
  comeback: ComebackConfig;
  armedComeback: TeamId | null;
  /** Placeholder public answer shown after reveal. */
  revealed: boolean;
}
export interface HostQuestionDraft { id: string; roundId: string; category?: string; prompt: string; answer: string; basePoints: number; subjectHostId?: string }

export interface SessionAdapter {
  subscribe(cb: (s: UiSession) => void): () => void;
  // player
  joinTeam(name: string, teamId: TeamId): string; // returns uid
  buzz(uid: string): Promise<'won' | 'lost' | 'closed'>;
  // host (protect with rules!)
  setScreen(s: ScreenId): void;
  selectRound(roundId: string): void;
  openQuestion(q: DraftLike): void;
  setBuzzerOpen(open: boolean): void;
  resetBuzzer(): void;
  reveal(): void;
  mark(teamId: TeamId, correct: boolean): void;
  undoLast(): void;
  manualScore(teamId: TeamId, delta: number): void;
  movePlayer(uid: string, teamId: TeamId): void;
  renameTeam(teamId: TeamId, name: string): void;
  setComeback(cfg: Partial<ComebackConfig>): void;
  armComeback(teamId: TeamId | null): void;
  reorderRounds(order: string[]): void;
  resetAll(): void;
  // private question bank (host only)
  listQuestions(roundId: string): HostQuestionDraft[];
  saveQuestion(q: HostQuestionDraft): void;
  hostAnswer(questionId: string): string | undefined;
}
type DraftLike = HostQuestionDraft | PublicQuestion;

const HOSTS: HostPersona[] = ['vikalp', 'nikhil', 'dakshita', 'harshal', 'sejal'].map(id => ({
  id, displayName: id[0].toUpperCase() + id.slice(1), imagePath: `/hosts/${id}.svg`,
}));
const KEY = 'hp-mock-session', BANK = 'hp-mock-bank';

function seedBank(): HostQuestionDraft[] {
  const out: HostQuestionDraft[] = [];
  const board = ['Category 1', 'Category 2', 'Category 3', 'Category 4'];
  board.forEach((c, ci) => [100, 200, 300, 400].forEach((p, pi) => out.push({
    id: `j-${ci}-${pi}`, roundId: 'round-jeopardy', category: c, prompt: `Placeholder Jeopardy clue (${c} for ${p})`, answer: 'PLACEHOLDER ANSWER', basePoints: p,
  })));
  HOSTS.forEach((h, i) => out.push({ id: `t-${i}`, roundId: 'round-hosts', prompt: `Placeholder question about ${h.displayName}`, answer: 'PLACEHOLDER ANSWER', basePoints: 100, subjectHostId: h.id }));
  for (let i = 0; i < 5; i++) out.push({ id: `f-${i}`, roundId: 'round-flags', prompt: 'Which country does this flag belong to? (placeholder)', answer: 'PLACEHOLDER ANSWER', basePoints: 100 });
  return out;
}
function initial(): UiSession {
  return {
    match: { ...MOCK_SESSION, updatedAt: Date.now() }, hosts: HOSTS,
    buzz: { open: false, winner: null },
    board: { categories: ['Category 1', 'Category 2', 'Category 3', 'Category 4'], points: [100, 200, 300, 400] },
    comeback: { enabled: true, minDeficit: 300, minPercentBehind: 30, maxBonus: 300 },
    armedComeback: null, revealed: false,
  };
}
const load = <T,>(k: string, f: () => T): T => { try { const r = localStorage.getItem(k); if (r) return JSON.parse(r); } catch { /* ignore */ } return f(); };
const uid = () => 'p-' + Math.random().toString(36).slice(2, 9);

export function createMockAdapter(): SessionAdapter {
  const subs = new Set<(s: UiSession) => void>();
  const read = () => load<UiSession>(KEY, initial);
  const bank = () => load<HostQuestionDraft[]>(BANK, seedBank);
  const emit = () => { const s = read(); subs.forEach(f => f(s)); };
  const write = (fn: (s: UiSession) => void) => {
    const s = read(); fn(s); s.match.version++; s.match.updatedAt = Date.now();
    localStorage.setItem(KEY, JSON.stringify(s)); emit();
  };
  window.addEventListener('storage', e => { if (e.key === KEY) emit(); });
  const now = () => Date.now();
  const applyScore = (s: UiSession, teamId: TeamId, correct: boolean) => {
    const m = s.match, q = m.publicQuestion; if (!q || !m.currentQuestionInstanceId) return;
    const id = `${m.currentQuestionInstanceId}:${teamId}`;
    if (m.scoreEvents[id]) return; // idempotent
    let mult = 1, extra = 0;
    if (s.armedComeback === teamId) {
      if (correct) { mult = 2; extra = Math.min(q.basePoints, s.comeback.maxBonus); }
      m.comebackUsed[teamId] = true; s.armedComeback = null;
    }
    const delta = correct ? q.basePoints + (mult === 2 ? extra : 0) : -q.basePoints;
    const ev: ScoreEvent = { id, roundId: q.roundId, questionInstanceId: m.currentQuestionInstanceId, teamId, reason: correct ? 'correct' : 'incorrect', basePoints: q.basePoints, multiplier: mult, delta, createdAt: now(), createdBy: 'host' };
    m.scoreEvents[id] = ev; m.teams[teamId].score += delta;
    if (correct) { m.completedQuestionIds[q.id] = true; m.phase = 'scored'; s.buzz.open = false; }
  };
  return {
    subscribe(cb) { subs.add(cb); cb(read()); return () => { subs.delete(cb); }; },
    joinTeam(name, teamId) {
      const id = uid();
      write(s => { s.match.players[id] = { uid: id, displayName: name, teamId, joinedAt: now() }; s.match.teams[teamId].memberIds.push(id); });
      return id;
    },
    async buzz(id) {
      await new Promise(r => setTimeout(r, 350)); // simulate server round trip: UI shows PENDING
      let result: 'won' | 'lost' | 'closed' = 'closed';
      write(s => {
        const m = s.match, p = m.players[id];
        if (!s.buzz.open || !p || !m.currentQuestionInstanceId) return;
        if (s.buzz.winner) { result = 'lost'; return; }
        s.buzz.winner = { questionInstanceId: m.currentQuestionInstanceId, teamId: p.teamId, playerUid: id, committedAt: now() };
        s.buzz.open = false; m.phase = 'locked'; result = 'won';
      });
      return result;
    },
    setScreen(screenId) { write(s => { s.match.screenId = screenId; }); },
    selectRound(roundId) { write(s => { s.match.currentRoundId = roundId; s.match.publicQuestion = null; s.match.currentQuestionInstanceId = null; s.match.phase = 'idle'; s.buzz = { open: false, winner: null }; s.revealed = false; s.match.screenId = 'round-intro'; }); },
    openQuestion(q) {
      write(s => {
        const m = s.match;
        m.publicQuestion = { id: q.id, roundId: q.roundId, category: q.category, prompt: q.prompt, subjectHostId: q.subjectHostId, basePoints: q.basePoints, eligibleTeams: ['A', 'B'] };
        m.currentQuestionInstanceId = `${q.id}#${now()}`; m.phase = 'question'; m.revealedAnswer = null;
        s.buzz = { open: false, winner: null }; s.revealed = false; m.screenId = 'game';
      });
    },
    setBuzzerOpen(open) { write(s => { if (!s.match.publicQuestion) return; s.buzz.open = open; s.match.phase = open ? 'buzzing' : s.buzz.winner ? 'locked' : 'question'; }); },
    resetBuzzer() { write(s => { s.buzz = { open: true, winner: null }; if (s.match.publicQuestion) s.match.phase = 'buzzing'; }); },
    reveal() { write(s => { s.revealed = true; s.buzz.open = false; s.match.phase = 'revealed'; s.match.revealedAnswer = '(revealed answer shown here from Codex service)'; }); },
    mark(teamId, correct) { write(s => applyScore(s, teamId, correct)); },
    undoLast() {
      write(s => {
        const evs = Object.values(s.match.scoreEvents).filter(e => e.reason !== 'undo' && !Object.values(s.match.scoreEvents).some(u => u.reversesEventId === e.id)).sort((a, b) => b.createdAt - a.createdAt);
        const e = evs[0]; if (!e) return;
        const id = `undo:${e.id}`;
        s.match.scoreEvents[id] = { ...e, id, reason: 'undo', delta: -e.delta, reversesEventId: e.id, createdAt: now() };
        s.match.teams[e.teamId].score -= e.delta;
        if (e.reason === 'correct' && e.questionInstanceId === s.match.currentQuestionInstanceId) { delete s.match.completedQuestionIds[s.match.publicQuestion!.id]; s.match.phase = 'revealed'; }
      });
    },
    manualScore(teamId, delta) {
      write(s => { const id = `manual:${now()}:${teamId}`; s.match.scoreEvents[id] = { id, roundId: s.match.currentRoundId ?? '', teamId, reason: 'manual', basePoints: 0, multiplier: 1, delta, createdAt: now(), createdBy: 'host' }; s.match.teams[teamId].score += delta; });
    },
    movePlayer(id, teamId) {
      write(s => { const p = s.match.players[id]; if (!p) return; const t = s.match.teams; t[p.teamId].memberIds = t[p.teamId].memberIds.filter(x => x !== id); t[teamId].memberIds.push(id); p.teamId = teamId; });
    },
    renameTeam(teamId, name) { write(s => { s.match.teams[teamId].name = name; }); },
    setComeback(cfg) { write(s => { s.comeback = { ...s.comeback, ...cfg }; }); },
    armComeback(teamId) { write(s => { s.armedComeback = teamId; }); },
    reorderRounds(order) { write(s => { s.match.roundOrder = order; }); },
    resetAll() { localStorage.removeItem(KEY); emit(); },
    listQuestions(roundId) { return bank().filter(q => q.roundId === roundId); },
    saveQuestion(q) {
      const b = bank(); const i = b.findIndex(x => x.id === q.id); if (i >= 0) b[i] = q; else b.push(q);
      localStorage.setItem(BANK, JSON.stringify(b));
    },
    hostAnswer(id) { return bank().find(q => q.id === id)?.answer; },
  };
}

let singleton: SessionAdapter | null = null;
export const getAdapter = () => (singleton ??= createMockAdapter());

export function useSession() {
  const adapter = useMemo(getAdapter, []);
  const [state, setState] = useState<UiSession | null>(null);
  useEffect(() => adapter.subscribe(setState), [adapter]);
  return { adapter, state };
}

/** Comeback eligibility per ARCHITECTURE.md: trailing, >=30% behind AND >=300 deficit, unused. */
export function comebackEligible(s: UiSession, teamId: TeamId): boolean {
  const o: TeamId = teamId === 'A' ? 'B' : 'A';
  const mine = s.match.teams[teamId].score, theirs = s.match.teams[o].score, deficit = theirs - mine;
  if (!s.comeback.enabled || s.match.comebackUsed[teamId] || deficit <= 0) return false;
  return deficit >= s.comeback.minDeficit && (deficit / Math.max(theirs, 1)) * 100 >= s.comeback.minPercentBehind;
}
