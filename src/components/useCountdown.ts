import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { getFirebaseClients } from '../firebase/client';
import type { RapidState } from '../game';

/** Milliseconds left for a Rapid Fire turn, measured on the Firebase server clock so every screen agrees. */
export function useCountdown(r: RapidState | undefined): number {
  const [offset, setOffset] = useState(0), [, tick] = useState(0);
  useEffect(() => {
    try { return onValue(ref(getFirebaseClients().db, '.info/serverTimeOffset'), s => setOffset(Number(s.val()) || 0)); } catch { return undefined; }
  }, []);
  const running = r?.status === 'running';
  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => tick(n => n + 1), 100);
    return () => clearInterval(h);
  }, [running]);
  if (!r) return 0;
  if (r.status === 'running') return Math.max(0, (r.endsAt ?? 0) - (Date.now() + offset));
  if (r.status === 'paused') return r.remainingMs ?? 0;
  return r.status === 'ready' ? r.seconds * 1000 : 0;
}
export const clock = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
