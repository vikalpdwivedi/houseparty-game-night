/** Canonical contract. Both agents must not change this without coordination. */
export type TeamId = 'A' | 'B';
export type QuestionPhase = 'idle' | 'question' | 'buzzing' | 'locked' | 'revealed' | 'scored';
export type ScreenId = 'welcome' | 'lobby' | 'team-reveal' | 'round-intro' | 'game' | 'winner';

export interface Player {
  uid: string;
  displayName: string;
  teamId: TeamId;
  joinedAt: number;
  hostPersonaId?: string;
}
export interface Team {
  id: TeamId;
  name: string;
  memberIds: string[];
  hostPersonaIds: string[];
  score: number;
}
export interface HostPersona {
  id: string;
  displayName: string;
  imagePath: string;
  teamId?: TeamId;
}
export interface GameRound {
  id: string; // unique per appearance in the playlist
  gameType: string; // registered module key (jeopardy, trivia, flags, ...)
  title: string;
  order: number;
  config: Record<string, unknown>;
}
export interface PublicQuestion {
  id: string;
  roundId: string;
  category?: string;
  prompt: string;
  imageUrl?: string;
  subjectHostId?: string;
  basePoints: number;
  eligibleTeams: TeamId[];
  // No correctAnswer, options containing answer markers, or future questions here.
}
export interface BuzzerResult {
  questionInstanceId: string;
  teamId: TeamId;
  playerUid: string;
  committedAt?: number;
}
export interface ScoreEvent {
  id: string; // stable idempotency key, unique per score action
  roundId: string;
  questionInstanceId?: string;
  teamId: TeamId;
  reason: 'correct' | 'incorrect' | 'bonus' | 'manual' | 'undo';
  basePoints: number;
  multiplier: number;
  delta: number;
  createdAt: number;
  createdBy: string;
  reversesEventId?: string;
}
export interface MatchState {
  sessionId: string;
  screenId: ScreenId;
  phase: QuestionPhase;
  currentRoundId: string | null;
  currentQuestionInstanceId: string | null;
  publicQuestion: PublicQuestion | null;
  revealedAnswer?: string | null;
  teams: Record<TeamId, Team>;
  players: Record<string, Player>;
  roundOrder: string[];
  rounds: Record<string, GameRound>;
  completedQuestionIds: Record<string, true>;
  scoreEvents: Record<string, ScoreEvent>;
  comebackUsed: Record<TeamId, boolean>;
  version: number;
  updatedAt: number;
}
export interface GameModuleDefinition {
  type: string;
  label: string;
  canBuzz: boolean;
  canUseComeback: boolean;
  defaultBasePoints: number;
}
