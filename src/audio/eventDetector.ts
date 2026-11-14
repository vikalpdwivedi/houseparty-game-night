/**
 * Pure TV audio event detector. Turns committed Firebase snapshots into logical audio cues, exactly once each.
 * Presentation only: it never writes state and knows nothing about React or Web Audio.
 */
import type { SessionRecord } from '../game/model';
import type { ScreenId, TeamId } from '../shared/types';

export type CueName = 'teamA' | 'teamB' | 'correct' | 'incorrect' | 'award' | 'correctAward' | 'comeback' | 'roundIntro' | 'victory';
export interface AudioCue { id: string; cue: CueName; teamId?: TeamId; testEpoch?: string }

/** Buzzer-test confirmation as handed over by the (pending) Codex test subscription adapter. */
export interface TestConfirmation { epoch: string; teamId: TeamId; playerName?: string }

export interface AudioSnapshot {
  sessionId: string;
  screenId: ScreenId;
  roundId: string | null;
  questionInstanceId: string | null;
  winner: { questionInstanceId: string; teamId: TeamId } | null;
  scoreEvents: { id: string; reason: string; delta: number; teamId: TeamId }[];
  comebackTeam: TeamId | null;
  /** Only confirmations for the epoch currently active; anything else is stale and ignored. */
  /** Test subscription has emitted at least once. */
  testLoaded: boolean;
  /** Initial subscription burst (e.g. {} then stored confirmations) is over; earlier test events are history. */
  testSettled: boolean;
  activeTestEpoch: string | null;
  testConfirmations: TestConfirmation[];
}

export function snapshotOf(sessionId: string, rec: SessionRecord, test?: { epoch: string | null; confirmations: TestConfirmation[]; settled?: boolean }): AudioSnapshot {
  const s = rec.state, inst = s.currentQuestionInstanceId;
  const w = inst ? rec.buzzers?.[inst]?.winner : undefined;
  return {
    sessionId, screenId: s.screenId, roundId: s.currentRoundId, questionInstanceId: inst,
    winner: w && w.questionInstanceId === inst ? { questionInstanceId: w.questionInstanceId, teamId: w.teamId } : null,
    scoreEvents: Object.values(s.scoreEvents ?? {}).map(e => ({ id: e.id, reason: e.reason, delta: e.delta, teamId: e.teamId })),
    comebackTeam: rec.control?.comebackTeam ?? null,
    testLoaded: !!test, testSettled: !!test?.settled, activeTestEpoch: test?.epoch ?? null, testConfirmations: test?.confirmations ?? [],
  };
}

export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void }

export class AudioEventDetector {
  private consumed = new Set<string>();
  private baselined = false;
  private prevScreen: ScreenId | null = null;
  private readonly storeKey: string;

  constructor(sessionId: string, private store?: KeyValueStore) {
    this.storeKey = `tv-audio-consumed:${sessionId}`;
    try { for (const id of JSON.parse(store?.getItem(this.storeKey) ?? '[]') as string[]) this.consumed.add(id); } catch { /* storage unavailable: memory only */ }
  }

  /** Call on disconnect: the next snapshot is treated as history, not as live events. */
  rebaseline() { this.baselined = false; }

  /** Feed a committed snapshot. Returns cues to play; ids are consumed BEFORE returning. */
  ingest(snap: AudioSnapshot): AudioCue[] {
    const found = this.collect(snap);
    const fresh = found.filter(c => !this.consumed.has(c.id));
    for (const c of found) this.consumed.add(c.id);
    if (fresh.length) this.persist();
    // The test subscription loads independently and may emit {} before stored confirmations: until it settles, test events are history.
    const testHistory = snap.testLoaded && !snap.testSettled;
    const first = !this.baselined;
    this.baselined = true;
    this.prevScreen = snap.screenId;
    if (first) return [];
    return testHistory ? fresh.filter(c => !c.testEpoch) : fresh;
  }

  private collect(snap: AudioSnapshot): AudioCue[] {
    const out: AudioCue[] = [];
    if (snap.winner) out.push({ id: `buzz:${snap.winner.questionInstanceId}`, cue: snap.winner.teamId === 'A' ? 'teamA' : 'teamB', teamId: snap.winner.teamId });
    for (const e of snap.scoreEvents) {
      // Undo and zero-delta events are silent; an undo must never replay an award.
      if (e.reason === 'undo') continue;
      const id = `score:${e.id}`;
      if (e.reason === 'correct') out.push({ id, cue: e.delta > 0 ? 'correctAward' : 'correct', teamId: e.teamId });
      else if (e.reason === 'incorrect') out.push({ id, cue: 'incorrect', teamId: e.teamId });
      else if (e.delta > 0) out.push({ id, cue: 'award', teamId: e.teamId });
    }
    if (snap.comebackTeam) out.push({ id: `comeback:${snap.roundId ?? 'none'}:${snap.comebackTeam}`, cue: 'comeback', teamId: snap.comebackTeam });
    if (snap.screenId === 'round-intro' && snap.roundId) out.push({ id: `intro:${snap.roundId}`, cue: 'roundIntro' });
    if (snap.screenId === 'winner' && this.prevScreen !== 'winner') out.push({ id: `victory:${snap.sessionId}`, cue: 'victory' });
    if (snap.activeTestEpoch) for (const t of snap.testConfirmations) {
      if (t.epoch !== snap.activeTestEpoch) continue; // stale epoch
      out.push({ id: `test:${t.epoch}:${t.teamId}`, cue: t.teamId === 'A' ? 'teamA' : 'teamB', teamId: t.teamId, testEpoch: t.epoch });
    }
    return out;
  }

  private persist() { try { this.store?.setItem(this.storeKey, JSON.stringify([...this.consumed].slice(-500))); } catch { /* ignore */ } }
}

/** One detector per session per tab so React Strict Mode remounts share the consumed set. */
const detectors = new Map<string, AudioEventDetector>();
export function detectorFor(sessionId: string): AudioEventDetector {
  let d = detectors.get(sessionId);
  if (!d) {
    let store: KeyValueStore | undefined;
    try { store = window.sessionStorage; } catch { /* unavailable */ }
    d = new AudioEventDetector(sessionId, store); detectors.set(sessionId, d);
  }
  return d;
}
