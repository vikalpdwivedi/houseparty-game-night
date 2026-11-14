import { useEffect, useSyncExternalStore } from 'react';
import type { Conn, UiSession } from '../components/liveSession';
import type { BuzzerTestSnapshot } from './buzzerTestApi';
import { tvAudio } from './engine';
import { detectorFor, snapshotOf } from './eventDetector';

export function useAudioState() {
  const e = tvAudio();
  return useSyncExternalStore(e.subscribe, e.getState, e.getState);
}

/** The single TV audio event consumer. Plays only committed, live, previously-unseen Firebase events. */
export function useTvAudioEvents(sessionId: string, s: UiSession | null | undefined, conn: Conn, test: BuzzerTestSnapshot | null) {
  useEffect(() => {
    const d = detectorFor(sessionId);
    if (conn !== 'live' || !s) { d.rebaseline(); return; }
    const cues = d.ingest(snapshotOf(sessionId, s.record, test ? { epoch: test.active ? test.epoch : null, confirmations: Object.values(test.confirmed).filter((a): a is NonNullable<typeof a> => !!a) } : undefined));
    // Detector already consumed these ids; muted/disabled engine drops them (no backlog).
    for (const c of cues) tvAudio().play(c.cue);
  }, [sessionId, s, conn, test]);
}
