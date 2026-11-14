/** UI-side helpers over the Codex buzzer-test service (src/game/buzzerTest.ts). */
import { useEffect, useState } from 'react';
import { isPreGame, subscribeBuzzerTest, type BuzzerTestSnapshot } from '../game';
import type { SessionRecord } from '../game';

export { resetBuzzerTest, startBuzzerTest, stopBuzzerTest, testBuzz, type BuzzerTestSnapshot, type TestAttempt } from '../game';

export function friendlyError(e: unknown): string {
  const m = (e as Error)?.message ?? '';
  if (/only available before/i.test(m)) return 'Buzzer test is only available in the idle lobby before the match starts.';
  if (/unknown/i.test(m)) return 'Connection lost — result unknown. Reconnect and check the status.';
  if (/membership/i.test(m)) return 'Join a team first.';
  if (/permission|denied|unauthor/i.test(m)) return 'Not allowed right now.';
  if (/network|offline|unavailable|timeout/i.test(m)) return 'Connection problem. Check your network and try again.';
  if (/stale|epoch|inactive|not active/i.test(m)) return 'The test was reset or ended. Wait for the next round.';
  return 'That did not go through. Please try again.';
}

/** Test mode only makes sense in the idle pre-game lobby; mirrors the backend guard. */
export const isPregame = (r: SessionRecord) => isPreGame(r);

export function useBuzzerTest(sessionId: string) {
  const [snap, setSnap] = useState<BuzzerTestSnapshot | null>(null); // null until first authoritative snapshot
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setSnap(null);
    try {
      return subscribeBuzzerTest(sessionId, s => { setError(null); setSnap({ active: !!s.active, epoch: s.epoch ?? null, confirmed: s.confirmed ?? {} }); }, e => setError(friendlyError(e)));
    } catch (e) { setError(friendlyError(e)); }
  }, [sessionId]);
  return { snap, error, active: !!snap?.active && !!snap.epoch };
}
