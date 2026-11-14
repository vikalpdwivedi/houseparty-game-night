import { onValue, ref, serverTimestamp, set } from 'firebase/database';
import type { TeamId } from '../shared/types';
import { getFirebaseClients } from '../firebase/client';
import { signInPlayer } from '../firebase/auth';
import { key } from './model';

/** Pre-game "does my buzzer reach the TV?" check. One overwritable record per guest; never touches scores or questions. */
export interface LobbyTest { teamId: TeamId; committedAt: number }

/** Resolves only after the server has accepted the write, so the phone can show a real confirmation. */
export async function lobbyBuzz(session: string, teamId: TeamId) {
  const user = await signInPlayer();
  await set(ref(getFirebaseClients().db, `lobbyTests/${key(session)}/${user.uid}`), { teamId, committedAt: serverTimestamp() });
}
export function subscribeLobbyTests(session: string, next: (tests: Record<string, LobbyTest>) => void, error: (e: Error) => void) {
  return onValue(ref(getFirebaseClients().db, `lobbyTests/${key(session)}`), s => next(s.val() ?? {}), error);
}
