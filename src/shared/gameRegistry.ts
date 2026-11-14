import type { GameModuleDefinition } from './types';
export const GAME_REGISTRY: Record<string, GameModuleDefinition> = {
  trivia: { type: 'trivia', label: 'Know Your Hosts', canBuzz: true, canUseComeback: true, defaultBasePoints: 100 },
  photo: { type: 'photo', label: 'Photo Hunt', canBuzz: true, canUseComeback: false, defaultBasePoints: 100 },
  jeopardy: { type: 'jeopardy', label: 'Jeopardy', canBuzz: false, canUseComeback: true, defaultBasePoints: 100 },
  rapid: { type: 'rapid', label: 'Rapid Fire', canBuzz: false, canUseComeback: false, defaultBasePoints: 100 },
  flags: { type: 'flags', label: 'Fun with Flags', canBuzz: true, canUseComeback: true, defaultBasePoints: 100 },
};
