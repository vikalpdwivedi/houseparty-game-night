import { onValue, ref, runTransaction, serverTimestamp } from 'firebase/database';
import type { BuzzerResult, TeamId } from '../shared/types';
import { getFirebaseClients } from '../firebase/client';
import { signInPlayer } from '../firebase/auth';
import { key } from './model';
export async function buzz(session: string, questionInstanceId: string, teamId: TeamId): Promise<{ status: 'won' | 'lost'; winner: BuzzerResult | null }> {
  const user = await signInPlayer();
  const target = ref(getFirebaseClients().db, `sessions/${key(session)}/buzzers/${key(questionInstanceId)}/winner`);
  // Caller must show PENDING until this promise resolves; rejection is not a win.
  const result = await runTransaction(target, current => current === null ? { questionInstanceId, teamId, playerUid: user.uid, committedAt: serverTimestamp() } : undefined, { applyLocally: false });
  const winner = result.snapshot.val() as BuzzerResult | null;
  return { status: result.committed && winner?.playerUid === user.uid ? 'won' : 'lost', winner };
}
export function subscribeWinner(session: string, instance: string, next: (winner: BuzzerResult | null) => void, error: (e: Error) => void) {
  return onValue(ref(getFirebaseClients().db, `sessions/${key(session)}/buzzers/${key(instance)}/winner`), s => next(s.val()), error);
}
