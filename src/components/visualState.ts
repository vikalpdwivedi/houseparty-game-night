/** Pure helpers that choose visual-asset states from the live Firebase match state. No JSX so they can be unit tested. */
import { GAME_REGISTRY } from '../shared/gameRegistry';
import type { MatchState, ScoreEvent, Team, TeamId } from '../shared/types';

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
export const DAILY_DOUBLE_BANNER = asset('ui/game_types/daily_double_banner.webp');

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

/** SVG used when a portrait WebP cannot load. */
export const portraitFallback = (personaId: string) => `/hosts/${personaId}.svg`;

/** The fixed team illustrations depict exactly these people. */
export const ART_MEMBERS: Record<TeamId, string[]> = { A: ['vikalp', 'nikhil'], B: ['dakshita', 'harshal'] };
/** True only when the session's assigned host personas for the team are exactly the people drawn in the art. Unassigned = unverifiable = false. */
export function teamArtMatches(team: Pick<Team, 'id' | 'hostPersonaIds'>): boolean {
  const have = new Set(team.hostPersonaIds ?? []), want = ART_MEMBERS[team.id];
  return have.size === want.length && want.every(id => have.has(id));
}
export const bothTeamArtsMatch = (m: Pick<MatchState, 'teams'>) => teamArtMatches(m.teams.A) && teamArtMatches(m.teams.B);

/** Titles baked into each game-type banner image. */
const BANNER_TITLE: Record<string, string> = { trivia: 'know your hosts', jeopardy: 'jeopardy', flags: 'fun with flags' };
const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');
/** Banner only when its embedded title equals the live round title; custom or numbered titles get HTML only. */
export function bannerForRound(round: { gameType: string; title: string } | null | undefined): string | undefined {
  if (!round) return undefined;
  return BANNER_TITLE[round.gameType] && norm(round.title) === BANNER_TITLE[round.gameType] ? GAME_BANNER[round.gameType] : undefined;
}

export type SpecialBanner = { kind: 'comeback'; teamId: TeamId } | { kind: 'dailyDouble' } | null;
/** Comeback / Daily Double come only from actual session control state, never inferred from points, category or scores. */
export function specialBanner(
  control: { comebackTeam?: TeamId; dailyDouble?: boolean } | undefined,
  m: Pick<MatchState, 'rounds' | 'currentRoundId' | 'comebackUsed' | 'publicQuestion'>,
): SpecialBanner {
  const round = m.currentRoundId ? m.rounds[m.currentRoundId] : null;
  const t = control?.comebackTeam;
  if (t && round && GAME_REGISTRY[round.gameType]?.canUseComeback && !m.comebackUsed?.[t]) return { kind: 'comeback', teamId: t };
  if (control?.dailyDouble === true && m.publicQuestion && !t) return { kind: 'dailyDouble' };
  return null;
}
