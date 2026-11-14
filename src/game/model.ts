import type { BuzzerResult, MatchState, TeamId } from '../shared/types';

export interface ComebackPolicy { enabled: boolean; deficitFraction: number; minimumDeficit: number; maxExtra: number }
export const DEFAULT_COMEBACK: ComebackPolicy = { enabled: true, deficitFraction: 0.3, minimumDeficit: 300, maxExtra: 300 };
export interface JeopardyControl {
  /** Team that picks the next tile; flips after every tile. */
  picker?: TeamId;
  /** Team answering first on the open tile. */
  turn?: TeamId;
  /** Hints revealed so far on the open tile. */
  hints?: string[];
  /** How many hints this tile has (so the TV can show empty slots). */
  hintTotal?: number;
  /** Per tile: points each team won (0 = tried, no points). */
  results?: Record<string, Partial<Record<TeamId, number>>>;
}
/** `log` entries are "<question index>:<c|w|s>" so a mis-tap can be undone exactly. */
export interface RapidTeam { correct: number; wrong: number; points?: number; done?: boolean; log?: string[] }
/** Rapid Fire: each team gets the same timed window; Sejal reads questions aloud and taps correct/wrong. Public (no answers live here). */
export interface RapidState {
  seconds: number; perCorrect: number; first: TeamId;
  /** Team currently up (null once both have played). */
  current: TeamId | null;
  /** Index of the question on screen; shared by both teams, so Team B carries on after Team A. */
  cursor: number;
  /** Number of uploaded questions (0 = host reads their own). */
  total: number;
  /** The question on the TV right now (public by design); absent between turns and after the last question. */
  prompt?: string;
  status: 'ready' | 'running' | 'paused' | 'finished';
  /** Server-time deadline while running. */
  endsAt?: number;
  /** Time left while paused. */
  remainingMs?: number;
  teams: Record<TeamId, RapidTeam>;
}
export interface SessionRecord {
  state: MatchState;
  buzzers?: Record<string, { winner?: BuzzerResult }>;
  control: {
    comebackPolicy: ComebackPolicy;
    matchStarted?: boolean;
    buzzerTest?: { active: boolean; epoch: string };
    comebackTeam?: TeamId;
    dailyDouble?: boolean;
    /** Team currently holding the exclusive second attempt after the other team answered wrong. */
    passedTo?: TeamId;
    attemptedTeams?: Partial<Record<TeamId, boolean>>;
    outcomes?: Record<string, string>;
    /** Turn-based Jeopardy (no buzzers). Public: only hints the host has already revealed. */
    jeopardy?: JeopardyControl;
    /** Rapid Fire progress per round instance. */
    rapid?: Record<string, RapidState>;
    undone?: Record<string, boolean>;
  };
}
export function key(value: string) {
  if (!value || value.length > 128 || /[.#$\[\]/\u0000-\u001f\u007f]/.test(value)) throw new Error('Invalid database key');
  return value;
}
export function normalize(record: SessionRecord): SessionRecord {
  const s = record.state;
  s.currentRoundId ??= null; s.currentQuestionInstanceId ??= null; s.publicQuestion ??= null;
  s.players ??= {}; s.rounds ??= {}; s.roundOrder ??= []; s.completedQuestionIds ??= {}; s.scoreEvents ??= {};
  for (const round of Object.values(s.rounds)) round.config ??= {};
  for (const team of Object.values(s.teams)) { team.memberIds = Object.values(s.players).filter(p => p.teamId === team.id).map(p => p.uid); team.hostPersonaIds ??= []; }
  return record;
}
export function canUseComeback(record: SessionRecord, team: TeamId) {
  const { state: s, control: c } = record;
  const deficit = s.teams[team === 'A' ? 'B' : 'A'].score - s.teams[team].score;
  const leader = s.teams[team === 'A' ? 'B' : 'A'].score;
  const index = s.currentRoundId ? s.roundOrder.indexOf(s.currentRoundId) : -1;
  return c.comebackPolicy.enabled && !s.comebackUsed[team] && index >= Math.floor(s.roundOrder.length / 2) && deficit >= c.comebackPolicy.minimumDeficit && deficit >= Math.max(0, leader) * c.comebackPolicy.deficitFraction;
}
