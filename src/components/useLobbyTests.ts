import { useEffect, useState } from 'react';
import { subscribeLobbyTests, type LobbyTest } from '../game';

/** Live pre-game buzzer checks, keyed by player uid. `loaded` is false until the first snapshot arrives. */
export function useLobbyTests(sessionId: string) {
  const [state, setState] = useState<{ tests: Record<string, LobbyTest>; loaded: boolean }>({ tests: {}, loaded: false });
  useEffect(() => {
    try { return subscribeLobbyTests(sessionId, tests => setState({ tests, loaded: true }), () => undefined); } catch { return undefined; }
  }, [sessionId]);
  return state;
}
