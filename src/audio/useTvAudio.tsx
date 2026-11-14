import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Conn, UiSession } from '../components/liveSession';
import type { BuzzerTestSnapshot } from './buzzerTestApi';
import { tvAudio } from './engine';
import { detectorFor } from './eventDetector';
import { TvAudioController } from './tvAudioController';

export function useAudioState() {
  const e = tvAudio();
  return useSyncExternalStore(e.subscribe, e.getState, e.getState);
}

/** The single TV audio event consumer. Plays only committed, live, previously-unseen Firebase events. */
export function useTvAudioEvents(sessionId: string, s: UiSession | null | undefined, conn: Conn, test: BuzzerTestSnapshot | null) {
  const ctrl = useRef<TvAudioController | null>(null);
  useEffect(() => {
    const c = new TvAudioController(sessionId, detectorFor(sessionId), cue => { tvAudio().play(cue); });
    ctrl.current = c;
    return () => { c.dispose(); if (ctrl.current === c) ctrl.current = null; };
  }, [sessionId]);
  useEffect(() => { ctrl.current?.setConn(conn); }, [sessionId, conn]);
  useEffect(() => { ctrl.current?.setTest(test); }, [sessionId, test]);
  useEffect(() => { ctrl.current?.setSession(s?.record ?? null); }, [sessionId, s]);
}
