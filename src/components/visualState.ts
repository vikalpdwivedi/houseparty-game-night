/** Pure helpers that choose visual-asset states from the live Firebase match state. No JSX so they can be unit tested. */
import type { MatchState, ScoreEvent, TeamId } from '../shared/types';

export const ASSET_BASE = '/assets/houseparty-v2';
export const asset = (path: string) => `${ASSET_BASE}/${path}`;

export const TEAM_ART = (id: TeamId) => {
  const l = id.toLowerCase();
  return {
    reveal: asset(`teams/reveal/team_${l}_reveal.webp`),
    buzzed: asset(`teams/buzzed/team_${l}_buzzed_first.webp`),
    correct: asset(`teams/answered/team_${l}_correct.webp`),
    incorrect: asset(`teams/answered/team_${l}_incorrect.webp`),
    winner: asset(`victory/team_${l}_wins.webp`),
  };
};
export const TIE_ART = asset('victory/tie.webp');
export const WELCOME_ART = asset('welcome/welcome_master_1600x900.webp');
export const portraitPath = (personaId: string) => asset(`characters/portraits/${personaId}_portrait_transparent.webp`);
export const GAME_BANNER: Record<string, string> = {
  trivia: asset('ui/game_types/trivia_banner.webp'),
  jeopardy: asset('ui/game_types/jeopardy_banner.webp'),
  flags: asset('ui/game_types/flags_banner.webp'),
};
export const COMEBACK_BANNER = asset('ui/game_types/comeback_banner.webp');

/** Final outcome from team scores. Tie => null winner. Never assumes a team. */
export function matchOutcome(m: Pick<MatchState, 'teams'>): { tie: boolean; winner: TeamId | null } {
  const a = m.teams.A.score, b = m.teams.B.score;
  return a === b ? { tie: true, winner: null } : { tie: false, winner: a > b ? 'A' : 'B' };
}

/** Latest un-reversed correct/incorrect score event for the displayed question instance, or null. */
export function questionResult(m: Pick<MatchState, 'scoreEvents' | 'currentQuestionInstanceId'>): ScoreEvent | null {
  const instance = m.currentQuestionInstanceId;
  if (!instance) return null;
  const events = Object.values(m.scoreEvents ?? {});
  const reversed = new Set(events.map(e => e.reversesEventId).filter(Boolean));
  const mine = events.filter(e => e.questionInstanceId === instance && (e.reason === 'correct' || e.reason === 'incorrect') && !reversed.has(e.id));
  return mine.sort((x, y) => y.createdAt - x.createdAt)[0] ?? null;
}

export type QuestionArt = { kind: 'result'; teamId: TeamId; correct: boolean } | { kind: 'buzzed'; teamId: TeamId } | { kind: 'waiting' } | { kind: 'none' };

/** What decoration the TV question view should show. A result only replaces the buzzed art for the team it applies to. */
export function questionArt(m: Pick<MatchState, 'scoreEvents' | 'currentQuestionInstanceId' | 'phase' | 'publicQuestion'>, winnerTeam: TeamId | null, canBuzz: boolean): QuestionArt {
  const r = questionResult(m);
  if (r && (m.phase === 'scored' || r.teamId === winnerTeam)) return { kind: 'result', teamId: r.teamId, correct: r.reason === 'correct' };
  if (winnerTeam) return { kind: 'buzzed', teamId: winnerTeam };
  if (m.publicQuestion && canBuzz && (m.phase === 'question' || m.phase === 'buzzing')) return { kind: 'waiting' };
  return { kind: 'none' };
}
