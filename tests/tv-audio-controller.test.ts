import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioEngine } from '../src/audio/engine';
import { AudioEventDetector, type CueName, type KeyValueStore } from '../src/audio/eventDetector';
import { TvAudioController, type Timers } from '../src/audio/tvAudioController';
import type { BuzzerTestSnapshot } from '../src/game/buzzerTest';
import type { SessionRecord } from '../src/game/model';

const mem = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
function fakeTimers() {
  let q: { id: number; fn: () => void }[] = []; let n = 0;
  const timers: Timers = { set: fn => { q.push({ id: ++n, fn }); return n; }, clear: h => { q = q.filter(x => x.id !== h); } };
  return { timers, fire: () => { const c = q; q = []; c.forEach(x => x.fn()); } };
}
const rec = (o: { screen?: string; round?: string | null } = {}) => ({
  state: { screenId: o.screen ?? 'lobby', currentRoundId: o.round ?? null, currentQuestionInstanceId: null, scoreEvents: {} },
  buzzers: {}, control: {},
}) as unknown as SessionRecord;
const att = (epoch: string, teamId: 'A' | 'B') => ({ epoch, teamId, playerUid: 'u' + teamId, committedAt: 1 });
const snap = (epoch: string | null, confirmed: BuzzerTestSnapshot['confirmed'] = {}): BuzzerTestSnapshot => ({ active: !!epoch, epoch, confirmed });

function rig(store = mem()) {
  const played: CueName[] = [];
  const t = fakeTimers();
  const make = () => new TvAudioController('s', new AudioEventDetector('s', store), c => played.push(c), t.timers);
  return { played, t, make, store };
}

test('async subscription burst ({} then stored confirmations) is history, not sound', () => {
  const { played, t, make } = rig(); const c = make();
  c.setConn('live'); c.setSession(rec());
  c.setTest(snap('e1')); c.setTest(snap('e1', { A: att('e1', 'A') })); // stored confirmation arrives second
  assert.deepEqual(played, []);
  t.fire(); // settle window over
  assert.deepEqual(played, []);
  c.setTest(snap('e1', { A: att('e1', 'A'), B: att('e1', 'B') }));
  assert.deepEqual(played, ['teamB']); // only the genuinely new one
  c.setSession(rec()); c.setTest(snap('e1')); c.setTest(snap('e1', { A: att('e1', 'A'), B: att('e1', 'B') })); // backend re-emits on any session change
  assert.deepEqual(played, ['teamB']);
});
test('TV refresh mid-test: fresh controller + same-tab store stays silent; new epoch after reset plays', () => {
  const r = rig(); let c = r.make();
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1')); r.t.fire();
  c.setTest(snap('e1', { A: att('e1', 'A') })); assert.deepEqual(r.played, ['teamA']);
  c.dispose(); c = r.make(); // refresh / Strict Mode remount, same sessionStorage
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1')); c.setTest(snap('e1', { A: att('e1', 'A') })); r.t.fire();
  assert.deepEqual(r.played, ['teamA']);
  c.setTest(snap('e2')); c.setTest(snap('e2', { A: att('e2', 'A') }));
  assert.deepEqual(r.played, ['teamA', 'teamA']);
});
test('reconnect: confirmations made while offline or re-delivered on reconnect do not play', () => {
  const r = rig(); const c = r.make();
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1')); r.t.fire();
  c.setConn('offline');
  c.setTest(snap('e1', { B: att('e1', 'B') })); c.setSession(rec({ screen: 'round-intro', round: 'r1' }));
  c.setConn('live'); // listeners re-deliver
  c.setTest(snap('e1')); c.setTest(snap('e1', { B: att('e1', 'B') })); r.t.fire();
  assert.deepEqual(r.played, []);
  c.setSession(rec({ screen: 'round-intro', round: 'r2' })); // genuinely new after recovery
  assert.deepEqual(r.played, ['roundIntro']);
});
test('muted/disabled engine: events are dropped, nothing replays after enabling', async () => {
  let oscillators = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), start() {}, stop() {}, type: '' });
  const ctx: any = { state: 'suspended', currentTime: 0, destination: {}, createGain: node, createOscillator: () => { oscillators++; return node(); }, createDynamicsCompressor: node, resume: async () => { ctx.state = 'running'; }, close: async () => {} };
  const engine = new AudioEngine({ createContext: () => ctx, storage: mem() });
  const t = fakeTimers(); const store = mem();
  const c = new TvAudioController('s', new AudioEventDetector('s', store), cue => { engine.play(cue); }, t.timers);
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1')); t.fire();
  c.setTest(snap('e1', { A: att('e1', 'A') })); // engine disabled
  c.setSession(rec({ screen: 'round-intro', round: 'r1' }));
  await engine.enable(); engine.setMuted(true);
  c.setTest(snap('e1', { A: att('e1', 'A'), B: att('e1', 'B') })); // muted
  engine.setMuted(false);
  c.setSession(rec({ screen: 'round-intro', round: 'r1' })); c.setTest(snap('e1', { A: att('e1', 'A'), B: att('e1', 'B') }));
  assert.equal(oscillators, 0);
  c.setSession(rec({ screen: 'round-intro', round: 'r2' })); // new live event now plays
  assert.ok(oscillators > 0);
});
