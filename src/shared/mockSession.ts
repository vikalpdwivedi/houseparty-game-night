import type { MatchState } from './types';
export const MOCK_SESSION: MatchState = {
  sessionId: 'DEMO123', screenId: 'welcome', phase: 'idle',
  currentRoundId: 'round-hosts', currentQuestionInstanceId: null, publicQuestion: null,
  teams: {
    A: { id: 'A', name: 'Team A', memberIds: [], hostPersonaIds: ['vikalp','nikhil'], score: 0 },
    B: { id: 'B', name: 'Team B', memberIds: [], hostPersonaIds: ['dakshita','harshal'], score: 0 },
  },
  players: {},
  rounds: {
    'round-hosts': { id: 'round-hosts', gameType: 'trivia', title: 'Know Your Hosts', order: 0, config: {} },
    'round-jeopardy': { id: 'round-jeopardy', gameType: 'jeopardy', title: 'Jeopardy', order: 1, config: {} },
    'round-flags': { id: 'round-flags', gameType: 'flags', title: 'Fun with Flags', order: 2, config: {} },
  },
  roundOrder: ['round-hosts','round-jeopardy','round-flags'],
  completedQuestionIds: {}, scoreEvents: {}, comebackUsed: {A:false,B:false},
  version: 1, updatedAt: Date.now(),
};
