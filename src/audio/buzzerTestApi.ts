/**
 * UI-side binding to Codex's buzzer-test service (approved contract). Types are declared here because
 * src/game/** is Codex-owned; functions are resolved from '../game' at call time so the UI compiles and
 * fails safely ("not available") until the engine exports land.
 */
import { useEffect, useState } from 'react';
import * as game from '../game';
import type { MatchState, TeamId } from '../shared/types';

export interface TestAttempt { epoch: string; teamId: TeamId; playerUid: string; committedAt: number }
export interface BuzzerTestSnapshot { active: boolean; epoch: string | null; confirmed: Partial<Record<TeamId, TestAttempt>> }
export interface BuzzerTestApi {
  startBuzzerTest(sessionId: string): Promise<void>;
  resetBuzzerTest(sessionId: string): Promise<void>;
  stopBuzzerTest(sessionId: string): Promise<void>;
  testBuzz(sessionId: string, epoch: string, teamId: TeamId): Promise<{ status: 'confirmed' | 'already-confirmed'; attempt: TestAttempt }>;
  subscribeBuzzerTest(sessionId: string, onUpdate: (s: BuzzerTestSnapshot) => void, onError: (e: Error) => void): () => void;
}
const api = game as unknown as Partial<BuzzerTestApi>;
const missing = () => new Error('Buzzer test is not available in this build yet.');
const call = <K extends keyof BuzzerTestApi>(k: K) => ((...a: unknown[]) => {
  const f = api[k] as ((...x: unknown[]) => unknown) | undefined;
  if (!f) return Promise.reject(missing());
  try { return f(...a); } catch (e) { return Promise.reject(e); }
}) as BuzzerTestApi[K];
export const startBuzzerTest = call('startBuzzerTest');
export const resetBuzzerTest = call('resetBuzzerTest');
export const stopBuzzerTest = call('stopBuzzerTest');
export const testBuzz = call('testBuzz');

export function friendlyError(e: unknown): string {
  const m = (e as Error)?.message ?? '';
  if (/not available/i.test(m)) return m;
  if (/permission|denied|unauthor/i.test(m)) return 'Not allowed right now.';
  if (/network|offline|unavailable|timeout/i.test(m)) return 'Connection problem. Check your network and try again.';
  if (/stale|epoch|inactive|not active/i.test(m)) return 'The test was reset or ended. Wait for the next round.';
  return 'That did not go through. Please try again.';
}

/** Test mode only makes sense before gameplay starts. */
export const isPregame = (m: MatchState) => !m.currentRoundId && !m.publicQuestion && m.screenId !== 'game' && m.screenId !== 'winner';

export function useBuzzerTest(sessionId: string) {
  const [snap, setSnap] = useState<BuzzerTestSnapshot | null>(null); // null until first authoritative snapshot
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setSnap(null);
    const sub = api.subscribeBuzzerTest;
    if (!sub) { setError(missing().message); return; }
    try {
      return sub(sessionId, s => { setError(null); setSnap({ active: !!s.active, epoch: s.epoch ?? null, confirmed: s.confirmed ?? {} }); }, e => setError(friendlyError(e)));
    } catch (e) { setError(friendlyError(e)); }
  }, [sessionId]);
  return { snap, error, active: !!snap?.active && !!snap.epoch };
}
