import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioEngine } from '../src/audio/engine';
import { AudioEventDetector, type CueName, type KeyValueStore } from '../src/audio/eventDetector';
import { TvAudioController } from '../src/audio/tvAudioController';
import type { BuzzerTestSnapshot } from '../src/game/buzzerTest';
import type { SessionRecord } from '../src/game/model';

const mem = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const rec = (o: { screen?: string; round?: string | null } = {}) => ({
  state: { screenId: o.screen ?? 'lobby', currentRoundId: o.round ?? null, currentQuestionInstanceId: null, scoreEvents: {} },
  buzzers: {}, control: {},
}) as unknown as SessionRecord;
const att = (epoch: string, teamId: 'A' | 'B') => ({ epoch, teamId, playerUid: 'u' + teamId, committedAt: 1 });
const snap = (epoch: string | null, confirmed: BuzzerTestSnapshot['confirmed'] = {}): BuzzerTestSnapshot => ({ active: !!epoch, epoch, confirmed });

function rig(store = mem()) {
  const played: CueName[] = [];
  const make = () => new TvAudioController('s', new AudioEventDetector('s', store), c => played.push(c));
  return { played, make, store };
}

test('first authoritative snapshot with stored confirmations is history, even if delayed by seconds', () => {
  const { played, make } = rig(); const c = make();
  c.setConn('live'); c.setSession(rec());
  c.setTest(snap('e1', { A: att('e1', 'A') })); // codex emits only after epoch data loads
  assert.deepEqual(played, []);
  c.setTest(snap('e1', { A: att('e1', 'A'), B: att('e1', 'B') }));
  assert.deepEqual(played, ['teamB']); // only the genuinely new one
  c.setSession(rec()); // unrelated session update
  assert.deepEqual(played, ['teamB']);
});
test('TV refresh mid-test: fresh controller + same-tab store stays silent; new epoch after reset plays', () => {
  const r = rig(); let c = r.make();
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1'));
  c.setTest(snap('e1', { A: att('e1', 'A') })); assert.deepEqual(r.played, ['teamA']);
  c.dispose(); c = r.make(); // refresh / Strict Mode remount, same sessionStorage
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1', { A: att('e1', 'A') }));
  assert.deepEqual(r.played, ['teamA']);
  c.setTest(snap('e2')); c.setTest(snap('e2', { A: att('e2', 'A') }));
  assert.deepEqual(r.played, ['teamA', 'teamA']);
});
test('reconnect: confirmations made while offline or re-delivered on reconnect do not play', () => {
  const r = rig(); const c = r.make();
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1'));
  c.setConn('offline');
  c.setTest(snap('e1', { B: att('e1', 'B') })); c.setSession(rec({ screen: 'round-intro', round: 'r1' }));
  c.setConn('live'); // listeners re-deliver
  c.setTest(snap('e1', { B: att('e1', 'B') })); // first delivery after reconnect = history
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
  const store = mem();
  const c = new TvAudioController('s', new AudioEventDetector('s', store), cue => { engine.play(cue); });
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1'));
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

test('delayed initial subscription: session loads first, test snapshot arrives much later, still history', () => {
  const { played, make } = rig(); const c = make();
  c.setConn('live'); c.setSession(rec({ screen: 'round-intro', round: 'r1' }));
  c.setTest(null); c.setSession(rec({ screen: 'round-intro', round: 'r1' })); // seconds pass, no test data
  c.setTest(snap('e1', { A: att('e1', 'A'), B: att('e1', 'B') }));
  assert.deepEqual(played, []);
});
test('immediate live confirmation right after initialization plays at once', () => {
  const { played, make } = rig(); const c = make();
  c.setConn('live'); c.setSession(rec());
  c.setTest(snap('e1')); // baseline (empty)
  c.setTest(snap('e1', { B: att('e1', 'B') })); // no waiting window
  assert.deepEqual(played, ['teamB']);
});
test('test session loaded before session record: still absorbed as history', () => {
  const { played, make } = rig(); const c = make();
  c.setConn('live'); c.setTest(snap('e1', { A: att('e1', 'A') }));
  c.setSession(rec());
  assert.deepEqual(played, []);
  c.setTest(snap('e1', { A: att('e1', 'A'), B: att('e1', 'B') }));
  assert.deepEqual(played, ['teamB']);
});

test('offline/cached callbacks cannot satisfy the post-reconnect baseline', () => {
  const { played, make } = rig(); const c = make();
  c.setConn('live'); c.setSession(rec()); c.setTest(snap('e1')); // baseline
  c.setConn('offline');
  c.setTest(snap('e1', { A: att('e1', 'A') })); // stale callback while offline
  c.setConn('live');
  c.setTest(snap('e1', { A: att('e1', 'A'), B: att('e1', 'B') })); // authoritative recovery, predates reconnect
  assert.deepEqual(played, []);
  c.setTest(snap('e2')); c.setTest(snap('e2', { B: att('e2', 'B') })); // genuinely new, fresh epoch
  assert.deepEqual(played, ['teamB']);
});
