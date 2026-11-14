/**
 * Non-React TV audio coordinator: feeds session + buzzer-test streams to the detector and plays what is new.
 * Event-driven baseline: the first authoritative buzzer-test snapshot after connecting (however late) is history.
 * Codex's subscription stays silent until the epoch's confirmations have really loaded, so that snapshot is complete.
 */
import type { SessionRecord } from '../game/model';
import type { BuzzerTestSnapshot } from '../game/buzzerTest';
import type { AudioEventDetector, CueName } from './eventDetector';
import { snapshotOf } from './eventDetector';

export class TvAudioController {
  private conn: 'connecting' | 'live' | 'offline' = 'connecting';
  private session: SessionRecord | null = null;
  private test: BuzzerTestSnapshot | null = null;
  /** Next delivered test snapshot is history (initial load, or first after a disconnect). */
  private testPending = true;
  private testFresh = false;
  private everLive = false;
  private disposed = false;

  constructor(private sessionId: string, private detector: AudioEventDetector, private play: (cue: CueName) => void) {}

  setConn(c: 'connecting' | 'live' | 'offline') {
    if (c === this.conn) return;
    this.conn = c;
    if (c === 'live') this.everLive = true;
    if (c !== 'live') { this.detector.rebaseline(); this.testPending = true; this.testFresh = false; return; }
    this.evaluate();
  }
  setSession(r: SessionRecord | null) { this.session = r; this.evaluate(); }
  setTest(t: BuzzerTestSnapshot | null) {
    this.test = t;
    // Callbacks received while disconnected (after having been live) are stale/cached and cannot serve as the
    // post-reconnect baseline. Before the first connection they may (initial load can precede the connection flag).
    if (t && (this.conn === 'live' || !this.everLive)) this.testFresh = true;
    this.evaluate();
  }
  dispose() { this.disposed = true; }

  private evaluate() {
    if (this.disposed || this.conn !== 'live' || !this.session) return;
    const t = this.test;
    const snap = snapshotOf(this.sessionId, this.session, t ? { epoch: t.active ? t.epoch : null, confirmations: Object.values(t.confirmed).filter((a): a is NonNullable<typeof a> => !!a), settled: !this.testPending } : undefined);
    // Ids are consumed inside ingest(); play() on a muted/disabled engine simply drops (no backlog).
    for (const c of this.detector.ingest(snap)) this.play(c.cue);
    if (this.testFresh) { this.testPending = false; this.testFresh = false; }
  }
}
