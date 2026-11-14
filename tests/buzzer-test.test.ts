import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { get, ref, set, serverTimestamp, goOffline, goOnline, onValue } from 'firebase/database';
import { fixture } from './fixture';
import { applyBuzzerTest, commitTestBuzz, subscribeBuzzerTestDatabase, type BuzzerTestSnapshot } from '../src/game/buzzerTest';
import { applyStartRound, commitSessionChange } from '../src/game/session';
let env: RulesTestEnvironment;
const enabled = !!process.env.FIREBASE_DATABASE_EMULATOR_HOST;
before(async () => { if (enabled) env = await initializeTestEnvironment({ projectId: 'demo-buzzer-test', database: { rules: await readFile('database.rules.json', 'utf8') } }); });
after(async () => { await env?.cleanup(); });
const seed = async () => {
  const r = fixture(); delete r.buzzers;
  Object.assign(r.state, { screenId: 'lobby', phase: 'idle', currentRoundId: null, currentQuestionInstanceId: null, publicQuestion: null });
  r.state.rounds = { r1: { id: 'r1', title: 'Dummy', gameType: 'trivia', order: 0, config: {} } };
  r.state.players = { alice: { uid: 'alice', displayName: 'Alice', teamId: 'A', joinedAt: 1 }, bob: { uid: 'bob', displayName: 'Bob', teamId: 'B', joinedAt: 1 } };
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async c => set(ref(c.database()), { hostAllowlist: { host: true }, sessions: { room: r }, privateQuestions: { room: { secret: { answer: 'private' } } } }));
  const host = env.authenticatedContext('host').database();
  await get(ref(host, 'sessions/room'));
  const change = (action: 'start' | 'reset' | 'stop', epoch?: string) => commitSessionChange(ref(host, 'sessions/room'), r => applyBuzzerTest(r, action, epoch));
  const alice = env.authenticatedContext('alice').database(), bob = env.authenticatedContext('bob').database();
  await Promise.all([get(ref(alice, 'sessions/room')), get(ref(bob, 'sessions/room'))]);
  const raw = (db = alice, epoch = 'one', team = 'A', uid = 'alice') => set(ref(db, `buzzerTests/room/${epoch}/${team}`), { epoch, teamId: team, playerUid: uid, committedAt: serverTimestamp() });
  return { host, alice, bob, change, raw };
};
test('test mode: host lifecycle, independent team commits, duplicate and recovery', { skip: !enabled, timeout: 20000 }, async () => {
  const { host, alice, bob, change, raw } = await seed();
  await change('start', 'one');
  const initial = (await get(ref(host, 'sessions/room'))).val();
  const results = await Promise.all([commitTestBuzz(alice, 'room', 'one', 'A', 'alice'), commitTestBuzz(bob, 'room', 'one', 'B', 'bob')]);
  assert.deepEqual(results.map(r => r.status), ['confirmed', 'confirmed']);
  assert.equal((await commitTestBuzz(alice, 'room', 'one', 'A', 'alice')).status, 'already-confirmed');
  await assertFails(raw()); await assertFails(set(ref(alice, 'buzzerTests/room/one/A'), null));
  const recovered = await new Promise<any>((resolve, reject) => {
    const dispose = subscribeBuzzerTestDatabase(env.unauthenticatedContext().database(), 'room', s => { if (s.confirmed.A && s.confirmed.B) { dispose(); resolve(s); } }, reject);
  });
  assert.equal(recovered.confirmed.A.playerUid, 'alice');
  const after = (await get(ref(host, 'sessions/room'))).val();
  delete initial.state.version; delete initial.state.updatedAt; delete after.state.version; delete after.state.updatedAt;
  assert.deepEqual(after.state, initial.state); assert.equal(after.buzzers, undefined);
  await change('reset', 'two'); await assertFails(raw());
  await commitTestBuzz(alice, 'room', 'two', 'A', 'alice');
  await change('stop'); await assertFails(raw(bob, 'two', 'B', 'bob'));
  await assert.rejects(commitTestBuzz(bob, 'room', 'two', 'B', 'bob'), /stopped|stale/);
});
test('test mode: rules deny spoofing, controls, malformed records and gameplay mutation', { skip: !enabled, timeout: 20000 }, async () => {
  const { alice, change, raw } = await seed(); await change('start', 'one');
  const stranger = env.authenticatedContext('stranger').database(), tv = env.unauthenticatedContext().database();
  await assertFails(raw(stranger)); await assertFails(raw(tv)); await assertFails(raw(alice, 'one', 'B'));
  await assertFails(raw(alice, 'old')); await assertFails(raw(alice, 'one', 'A', 'bob'));
  for (const path of ['control/buzzerTest/active', 'control/buzzerTest/epoch', 'control/matchStarted', 'state/teams/A/score', 'state/scoreEvents/fake', 'state/publicQuestion', 'state/completedQuestionIds/fake', 'state/comebackUsed/A', 'buzzers/fake/winner']) await assertFails(set(ref(alice, `sessions/room/${path}`), true));
  await assertFails(set(ref(alice, 'buzzerTests/room'), { one: { A: { epoch: 'one', teamId: 'A', playerUid: 'alice', committedAt: serverTimestamp() } } }));
  await assertFails(set(ref(alice, 'buzzerTests/room/one/A'), { epoch: 'one', teamId: 'A', playerUid: 'alice', committedAt: 1 }));
  await assertFails(get(ref(alice, 'privateQuestions/room')));
});
test('test mode: concurrent same-team transactions confirm once', { skip: !enabled, timeout: 20000 }, async () => {
  const { alice, change } = await seed(); await change('start', 'one');
  const second = env.authenticatedContext('alice').database(); await get(ref(second, 'sessions/room'));
  const results = await Promise.all([commitTestBuzz(alice, 'room', 'one', 'A', 'alice'), commitTestBuzz(second, 'room', 'one', 'A', 'alice')]);
  assert.deepEqual(results.map(r => r.status).sort(), ['already-confirmed', 'confirmed']);
});
test('test mode: round-start race shuts down atomically and guard survives return to lobby', { skip: !enabled, timeout: 20000 }, async () => {
  const { host, alice, change, raw } = await seed(); await change('start', 'one');
  await Promise.allSettled([commitTestBuzz(alice, 'room', 'one', 'A', 'alice'), commitSessionChange(ref(host, 'sessions/room'), r => applyStartRound(r, 'r1'))]);
  const r = (await get(ref(host, 'sessions/room'))).val();
  assert.equal(r.control.matchStarted, true); assert.equal(r.control.buzzerTest.active, false);
  await assertFails(raw());
  await commitSessionChange(ref(host, 'sessions/room'), r => { r.state.screenId = 'lobby'; r.state.phase = 'idle'; r.state.currentRoundId = null; });
  await assert.rejects(change('start', 'two'), /before the match/);
  await assertFails(set(ref(host, 'sessions/room/control/matchStarted'), null));
  await assertFails(set(ref(host, 'sessions/room/control/buzzerTest'), { active: true, epoch: 'two' }));
});
test('test mode: queued old-epoch and stopped writes fail after reconnect; offline API rejects', { skip: !enabled, timeout: 20000 }, async () => {
  const { alice, change, raw } = await seed(); await change('start', 'one');
  goOffline(alice);
  await assert.rejects(commitTestBuzz(alice, 'room', 'one', 'A', 'alice'), /Offline/);
  const pending = raw(); const rejected = assertFails(pending);
  await change('reset', 'two'); goOnline(alice); await rejected;
  await get(ref(alice, 'sessions/room'));
  goOffline(alice); const stopped = assertFails(raw(alice, 'two'));
  await change('stop'); goOnline(alice); await stopped;
  await change('start', 'three'); await get(ref(alice, 'sessions/room'));
  goOffline(alice); const gameplay = assertFails(raw(alice, 'three'));
  const host = env.authenticatedContext('host').database(); await get(ref(host, 'sessions/room'));
  await commitSessionChange(ref(host, 'sessions/room'), r => applyStartRound(r, 'r1'));
  goOnline(alice); await gameplay;
});

// Wait on actual emulator events; a short settling window also catches unwanted
// duplicate/placeholder callbacks after each observed state transition.
const settle = () => new Promise(resolve => setTimeout(resolve, 75));
function observe(db: import('firebase/database').Database) {
  const snapshots: BuzzerTestSnapshot[] = [];
  const errors: Error[] = [];
  const dispose = subscribeBuzzerTestDatabase(db, 'room', s => snapshots.push(s), e => errors.push(e));
  const wait = async (predicate: (s: BuzzerTestSnapshot) => boolean) => {
    const deadline = Date.now() + 5000;
    while (!snapshots.some(predicate)) {
      assert.deepEqual(errors, []);
      if (Date.now() > deadline) assert.fail('Timed out waiting for subscription snapshot');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    await settle();
  };
  return { snapshots, errors, dispose, wait };
}
test('test subscription: fresh subscription emits stored confirmations without a loading placeholder', { skip: !enabled, timeout: 20000 }, async () => {
  const { alice, change } = await seed(); await change('start', 'one');
  await commitTestBuzz(alice, 'room', 'one', 'A', 'alice');
  const watcher = observe(env.unauthenticatedContext().database());
  try {
    await watcher.wait(s => !!s.confirmed.A);
    assert.equal(watcher.snapshots.length, 1);
    assert.equal(watcher.snapshots[0].confirmed.A?.playerUid, 'alice');
    assert.equal(watcher.snapshots[0].epoch, 'one');
  } finally { watcher.dispose(); }
});
test('test subscription: unrelated session updates and stop retain confirmations without repeats', { skip: !enabled, timeout: 20000 }, async () => {
  const { host, alice, change } = await seed(); await change('start', 'one');
  await commitTestBuzz(alice, 'room', 'one', 'A', 'alice');
  const watcher = observe(env.unauthenticatedContext().database());
  try {
    await watcher.wait(s => !!s.confirmed.A);
    await commitSessionChange(ref(host, 'sessions/room'), r => { r.state.teams.A.name = 'Renamed'; });
    await settle();
    assert.equal(watcher.snapshots.length, 1);
    await change('stop'); await watcher.wait(s => !s.active);
    assert.equal(watcher.snapshots.length, 2);
    assert.deepEqual(watcher.snapshots[1].confirmed, watcher.snapshots[0].confirmed);
    assert.equal(watcher.snapshots[1].epoch, 'one');
  } finally { watcher.dispose(); }
});
test('test subscription: reset loads only selected epoch; reconnect preserves or recovers confirmations', { skip: !enabled, timeout: 20000 }, async () => {
  const { alice, bob, change } = await seed(); await change('start', 'one');
  await commitTestBuzz(alice, 'room', 'one', 'A', 'alice');
  // Pre-existing data makes a synthetic empty reset snapshot detectable.
  await env.withSecurityRulesDisabled(async c => set(ref(c.database(), 'buzzerTests/room/two/B'), { epoch: 'two', teamId: 'B', playerUid: 'bob', committedAt: 1 }));
  const db = env.unauthenticatedContext().database();
  const watcher = observe(db);
  try {
    await watcher.wait(s => s.epoch === 'one');
    await change('reset', 'two'); await watcher.wait(s => s.epoch === 'two');
    assert.equal(watcher.snapshots.length, 2);
    assert.deepEqual(Object.keys(watcher.snapshots[1].confirmed), ['B']);
    await change('reset', 'three'); await watcher.wait(s => s.epoch === 'three');
    assert.deepEqual(watcher.snapshots[2].confirmed, {});
    goOffline(db); await settle(); goOnline(db);
    await new Promise<void>((resolve, reject) => {
      const off = onValue(ref(db, '.info/connected'), s => { if (s.val()) { off(); resolve(); } }, reject);
    });
    await settle(); assert.equal(watcher.snapshots.length, 3);
    goOffline(db); await settle();
    await commitTestBuzz(bob, 'room', 'three', 'B', 'bob');
    goOnline(db); await watcher.wait(s => s.epoch === 'three' && !!s.confirmed.B);
    assert.equal(watcher.snapshots.length, 4);
    assert.equal(watcher.snapshots[3].confirmed.A, undefined);
    assert.equal(watcher.snapshots[3].confirmed.B?.epoch, 'three');
    assert.deepEqual(watcher.errors, []);
  } finally { goOnline(db); watcher.dispose(); }
});
