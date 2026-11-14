import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioEngine, clampVolume } from '../src/audio/engine';
import { AudioEventDetector, type AudioSnapshot, type KeyValueStore } from '../src/audio/eventDetector';

const base = (o: Partial<AudioSnapshot> = {}): AudioSnapshot => ({ sessionId: 's', screenId: 'game', roundId: 'r1', questionInstanceId: 'q1', winner: null, scoreEvents: [], comebackTeam: null, testLoaded: false, testSettled: false, activeTestEpoch: null, testConfirmations: [], ...o });
const mem = (): KeyValueStore & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const live = (d: AudioEventDetector) => d.ingest(base()); // baseline

test('first subscription does not replay history', () => {
  const d = new AudioEventDetector('s');
  assert.deepEqual(d.ingest(base({ winner: { questionInstanceId: 'q1', teamId: 'A' }, scoreEvents: [{ id: 'e1', reason: 'correct', delta: 100, teamId: 'A' }], screenId: 'winner' })), []);
});
test('new Team A / Team B wins play once; repeats do not replay', () => {
  const d = new AudioEventDetector('s'); live(d);
  const a = base({ winner: { questionInstanceId: 'q1', teamId: 'A' } });
  assert.deepEqual(d.ingest(a).map(c => c.cue), ['teamA']);
  assert.deepEqual(d.ingest(a), []); assert.deepEqual(d.ingest({ ...a }), []);
  assert.deepEqual(d.ingest(base({ questionInstanceId: 'q2', winner: { questionInstanceId: 'q2', teamId: 'B' } })).map(c => c.cue), ['teamB']);
});
test('strict-mode remount and refresh share store and do not replay', () => {
  const store = mem(); const d1 = new AudioEventDetector('s', store); live(d1);
  const win = base({ winner: { questionInstanceId: 'q1', teamId: 'A' } });
  assert.equal(d1.ingest(win).length, 1);
  const d2 = new AudioEventDetector('s', store); // refresh / remount
  assert.deepEqual(d2.ingest(win), []); assert.deepEqual(d2.ingest(win), []);
});
test('reconnect rebaseline swallows events missed offline', () => {
  const d = new AudioEventDetector('s'); live(d);
  d.rebaseline();
  assert.deepEqual(d.ingest(base({ winner: { questionInstanceId: 'q1', teamId: 'B' } })), []);
});
test('score events: correct => correct+award, incorrect, undo silent, duplicates silent', () => {
  const d = new AudioEventDetector('s'); live(d);
  const ev = (id: string, reason: string, delta: number) => ({ id, reason, delta, teamId: 'A' as const });
  assert.deepEqual(d.ingest(base({ scoreEvents: [ev('e1', 'correct', 200)] })).map(c => c.cue), ['correctAward']);
  assert.deepEqual(d.ingest(base({ scoreEvents: [ev('e1', 'correct', 200), ev('e2', 'incorrect', -200)] })).map(c => c.cue), ['incorrect']);
  assert.deepEqual(d.ingest(base({ scoreEvents: [ev('e1', 'correct', 200), ev('e2', 'incorrect', -200), ev('u1', 'undo', -200)] })), []);
  assert.deepEqual(d.ingest(base({ scoreEvents: [ev('e1', 'correct', 200), ev('e2', 'incorrect', -200), ev('u1', 'undo', -200), ev('m1', 'manual', 50)] })).map(c => c.cue), ['award']);
});
test('comeback, round intro and victory transitions', () => {
  const d = new AudioEventDetector('s'); live(d);
  assert.deepEqual(d.ingest(base({ comebackTeam: 'B' })).map(c => c.cue), ['comeback']);
  assert.deepEqual(d.ingest(base({ screenId: 'round-intro', roundId: 'r2' })).map(c => c.cue), ['roundIntro']);
  assert.deepEqual(d.ingest(base({ screenId: 'round-intro', roundId: 'r2' })), []);
  assert.deepEqual(d.ingest(base({ screenId: 'round-intro', roundId: 'r3' })).map(c => c.cue), ['roundIntro']); // new round while already on intro
  assert.deepEqual(d.ingest(base({ screenId: 'winner' })).map(c => c.cue), ['victory']);
});
test('test buzzer: confirmations present when the test subscription first loads are history', () => {
  const d = new AudioEventDetector('s'); live(d);
  const t = (epoch: string) => base({ testLoaded: true, testSettled: false, activeTestEpoch: 'e1', testConfirmations: [{ epoch, teamId: 'B' }] });
  assert.deepEqual(d.ingest(t('e1')), []);
  assert.deepEqual(d.ingest(base({ testLoaded: true, testSettled: true, activeTestEpoch: 'e1', testConfirmations: [{ epoch: 'e1', teamId: 'B' }, { epoch: 'e1', teamId: 'A' }] })).map(c => c.cue), ['teamA']);
});
test('test buzzer: new epoch plays again; stale epochs ignored', () => {
  const d = new AudioEventDetector('s'); live(d);
  const t = (epoch: string, active: string | null) => base({ testLoaded: true, testSettled: true, activeTestEpoch: active, testConfirmations: [{ epoch, teamId: 'A' }] });
  d.ingest(base({ testLoaded: true, testSettled: true }));
  assert.deepEqual(d.ingest(t('e1', 'e1')).map(c => c.cue), ['teamA']);
  assert.deepEqual(d.ingest(t('e1', 'e1')), []);
  assert.deepEqual(d.ingest(t('e1', 'e2')), []); // stale
  assert.deepEqual(d.ingest(t('e2', 'e2')).map(c => c.cue), ['teamA']); // after reset
});

// ---- engine with a fake AudioContext ----
function fakeCtx(final: 'running' | 'suspended') {
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), start() {}, stop() {}, type: '' });
  const ctx: any = { state: 'suspended', currentTime: 0, destination: {}, createGain: node, createOscillator: node, createDynamicsCompressor: node, resume: async () => { ctx.state = final; }, close: async () => {} };
  return ctx as AudioContext;
}
test('engine: blocked context reports error and never plays', async () => {
  const e = new AudioEngine({ createContext: () => fakeCtx('suspended'), storage: mem() });
  assert.equal(await e.enable(), false); assert.equal(e.getState().status, 'error'); assert.ok(e.getState().error);
  assert.equal(e.play('teamA'), false);
});
test('engine: resume rejection is caught', async () => {
  const c: any = fakeCtx('running'); c.resume = async () => { throw new Error('nope'); };
  const e = new AudioEngine({ createContext: () => c, storage: mem() });
  assert.equal(await e.enable(), false); assert.equal(e.getState().error, 'nope');
});
test('engine: enabled plays; muted drops without queueing; volume clamps and persists', async () => {
  const st = mem(); const e = new AudioEngine({ createContext: () => fakeCtx('running'), storage: st });
  assert.equal(e.play('teamA'), false); // not enabled yet
  assert.equal(await e.enable(), true); assert.equal(e.play('teamA'), true);
  e.setMuted(true); assert.equal(e.play('victory'), false); e.setMuted(false);
  e.setVolume(7); assert.equal(e.getState().volume, 1); e.setVolume(-3); assert.equal(e.getState().volume, 0);
  assert.equal(clampVolume(NaN), 0.7);
  assert.ok(st.m.get('tv-audio-prefs'));
  assert.equal(new AudioEngine({ createContext: () => fakeCtx('running'), storage: st }).getState().status, 'disabled'); // needs gesture again
});
