import assert from 'node:assert/strict';
import test from 'node:test';
import { applyRapidFinishTurn, applyRapidPause, applyRapidResume, applyRapidSetup, applyRapidStart, applyRapidTap, applyStartRound } from '../src/game';
import { fixture } from './fixture';

function room() {
  const r = fixture(); r.state.phase = 'idle'; r.state.publicQuestion = null; r.state.currentQuestionInstanceId = null;
  r.state.roundOrder = ['rf']; r.state.rounds = { rf: { id: 'rf', order: 0, title: 'Rapid Fire', gameType: 'rapid', config: {} } };
  applyStartRound(r, 'rf'); return r;
}
test('both teams get the same window; points come from the host and carry no leftovers between teams', () => {
  const r = room(), a0 = r.state.teams.A.score, b0 = r.state.teams.B.score;
  applyRapidSetup(r, { seconds: 60, perCorrect: 50, first: 'B' });
  assert.throws(() => applyRapidTap(r, 'correct', 1), /Nobody is playing/);
  applyRapidStart(r, 1000); const s = r.control.rapid!.rf;
  assert.equal(s.current, 'B'); assert.equal(s.endsAt, 61000);
  for (let i = 0; i < 4; i++) applyRapidTap(r, 'correct', 1); applyRapidTap(r, 'wrong', 1); applyRapidTap(r, 'correct', -1);
  assert.deepEqual([s.teams.B.correct, s.teams.B.wrong], [3, 1]);
  assert.throws(() => applyRapidSetup(r, { seconds: 30, perCorrect: 10, first: 'A' }), /already started/);
  applyRapidFinishTurn(r, 3 * s.perCorrect, 'host', 5);
  assert.equal(r.state.teams.B.score, b0 + 150); assert.equal(r.state.teams.A.score, a0);
  assert.equal(s.current, 'A'); assert.equal(s.status, 'ready'); assert.equal(s.endsAt, undefined);
  applyRapidStart(r, 9000); assert.equal(s.endsAt, 69000); assert.deepEqual(s.teams.A, { correct: 0, wrong: 0 });
  applyRapidTap(r, 'correct', 1); applyRapidFinishTurn(r, 80, 'host', 6); // host can override the automatic total
  assert.equal(r.state.teams.A.score, a0 + 80); assert.equal(s.status, 'finished'); assert.equal(s.current, null);
  assert.throws(() => applyRapidFinishTurn(r, 10, 'host', 7), /No turn/);
});
test('pause keeps the remaining time; resume restarts from it', () => {
  const r = room(); applyRapidStart(r, 0); const s = r.control.rapid!.rf;
  applyRapidPause(r, 20000); assert.equal(s.remainingMs, 70000); assert.equal(s.endsAt, undefined);
  applyRapidTap(r, 'correct', 1); applyRapidResume(r, 50000); assert.equal(s.endsAt, 120000);
  assert.throws(() => applyRapidResume(r, 1), /not paused/);
});
test('validates time and points; only works in a Rapid Fire round', () => {
  const r = room();
  assert.throws(() => applyRapidSetup(r, { seconds: 5, perCorrect: 10, first: 'A' }), /Invalid time/);
  assert.throws(() => applyRapidSetup(r, { seconds: 60, perCorrect: -1, first: 'A' }), /Invalid points/);
  const j = fixture(); j.state.rounds = { r2: { id: 'r2', order: 0, title: 'x', gameType: 'trivia', config: {} } }; j.state.currentRoundId = 'r2';
  assert.throws(() => applyRapidStart(j, 0), /not the current game/);
});
