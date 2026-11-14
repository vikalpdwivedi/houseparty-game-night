/** Non-React TV audio coordinator: feeds session + buzzer-test streams to the detector and plays what is new. */
import type { SessionRecord } from '../game/model';
import type { BuzzerTestSnapshot } from '../game/buzzerTest';
import type { AudioEventDetector, CueName } from './eventDetector';
import { snapshotOf } from './eventDetector';

export interface Timers { set(fn: () => void, ms: number): unknown; clear(h: unknown): void }
const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: h => clearTimeout(h as ReturnType<typeof setTimeout>) };
export const TEST_SETTLE_MS = 1500;

export class TvAudioController {
  private conn: 'connecting' | 'live' | 'offline' = 'connecting';
  private session: SessionRecord | null = null;
  private test: BuzzerTestSnapshot | null = null;
  private settled = false;
  private timer: unknown;
  private disposed = false;

  constructor(private sessionId: string, private detector: AudioEventDetector, private play: (cue: CueName) => void, private timers: Timers = realTimers, private settleMs = TEST_SETTLE_MS) {
    this.startSettle();
  }

  setConn(c: 'connecting' | 'live' | 'offline') {
    if (c === this.conn) return;
    this.conn = c;
    this.settled = false; this.timers.clear(this.timer);
    if (c !== 'live') { this.detector.rebaseline(); return; }
    this.startSettle(); this.evaluate();
  }
  setSession(r: SessionRecord | null) { this.session = r; this.evaluate(); }
  setTest(t: BuzzerTestSnapshot | null) { this.test = t; this.evaluate(); }
  dispose() { this.disposed = true; this.timers.clear(this.timer); }

  private startSettle() {
    this.timers.clear(this.timer);
    this.timer = this.timers.set(() => { this.settled = true; this.evaluate(); }, this.settleMs);
  }
  private evaluate() {
    if (this.disposed || this.conn !== 'live' || !this.session) return;
    const t = this.test;
    const snap = snapshotOf(this.sessionId, this.session, t ? { epoch: t.active ? t.epoch : null, confirmations: Object.values(t.confirmed).filter((a): a is NonNullable<typeof a> => !!a), settled: this.settled } : undefined);
    // Ids are consumed inside ingest(); play() on a muted/disabled engine simply drops (no backlog).
    for (const c of this.detector.ingest(snap)) this.play(c.cue);
  }
}
