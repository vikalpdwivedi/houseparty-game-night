import assert from 'node:assert/strict';
import test from 'node:test';
import { applyRapidFinishTurn, applyRapidPause, applyRapidResume, applyRapidSetup, applyRapidStart, applyRapidMark, applyRapidUndo, applyStartRound, parseRapidSheet, rapidItems } from '../src/game';
import { fixture } from './fixture';

function room() {
  const r = fixture(); r.state.phase = 'idle'; r.state.publicQuestion = null; r.state.currentQuestionInstanceId = null;
  r.state.roundOrder = ['rf']; r.state.rounds = { rf: { id: 'rf', order: 0, title: 'Rapid Fire', gameType: 'rapid', config: {} } };
  applyStartRound(r, 'rf'); return r;
}
test('both teams get the same window; points come from the host and carry no leftovers between teams', () => {
  const r = room(), a0 = r.state.teams.A.score, b0 = r.state.teams.B.score;
  applyRapidSetup(r, { seconds: 60, perCorrect: 50, first: 'B' });
  assert.throws(() => applyRapidMark(r, 'correct', 0), /Nobody is playing/);
  applyRapidStart(r, 1000); const s = r.control.rapid!.rf;
  assert.equal(s.current, 'B'); assert.equal(s.endsAt, 61000);
  for (let i = 0; i < 3; i++) applyRapidMark(r, 'correct', i); applyRapidMark(r, 'wrong', 3);
  assert.deepEqual([s.teams.B.correct, s.teams.B.wrong], [3, 1]);
  assert.throws(() => applyRapidSetup(r, { seconds: 30, perCorrect: 10, first: 'A' }), /already started/);
  applyRapidFinishTurn(r, 3 * s.perCorrect, 'host', 5);
  assert.equal(r.state.teams.B.score, b0 + 150); assert.equal(r.state.teams.A.score, a0);
  assert.equal(s.current, 'A'); assert.equal(s.status, 'ready'); assert.equal(s.endsAt, undefined);
  applyRapidStart(r, 9000); assert.equal(s.endsAt, 69000); assert.deepEqual(s.teams.A, { correct: 0, wrong: 0 });
  applyRapidMark(r, 'correct', s.cursor); applyRapidFinishTurn(r, 80, 'host', 6); // host can override the automatic total
  assert.equal(r.state.teams.A.score, a0 + 80); assert.equal(s.status, 'finished'); assert.equal(s.current, null);
  assert.throws(() => applyRapidFinishTurn(r, 10, 'host', 7), /No turn/);
});
test('pause keeps the remaining time; resume restarts from it', () => {
  const r = room(); applyRapidStart(r, 0); const s = r.control.rapid!.rf;
  applyRapidPause(r, 20000); assert.equal(s.remainingMs, 70000); assert.equal(s.endsAt, undefined);
  applyRapidMark(r, 'correct', 0); applyRapidResume(r, 50000); assert.equal(s.endsAt, 120000);
  assert.throws(() => applyRapidResume(r, 1), /not paused/);
});
test('validates time and points; only works in a Rapid Fire round', () => {
  const r = room();
  assert.throws(() => applyRapidSetup(r, { seconds: 5, perCorrect: 10, first: 'A' }), /Invalid time/);
  assert.throws(() => applyRapidSetup(r, { seconds: 60, perCorrect: -1, first: 'A' }), /Invalid points/);
  const j = fixture(); j.state.rounds = { r2: { id: 'r2', order: 0, title: 'x', gameType: 'trivia', config: {} } }; j.state.currentRoundId = 'r2';
  assert.throws(() => applyRapidStart(j, 0), /not the current game/);
});

test('questions: TV shows only the current one, double-taps are harmless, and team 2 continues where team 1 stopped', () => {
  const r = room(), items = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'];
  applyRapidStart(r, 0, { total: 5, prompt: items[0] }); const s = r.control.rapid!.rf;
  assert.equal(s.prompt, 'Q1'); assert.equal(JSON.stringify(r.state).includes('Q2'), false);
  applyRapidMark(r, 'correct', 0, items[1]); assert.throws(() => applyRapidMark(r, 'correct', 0, items[1]), /already marked/);
  applyRapidMark(r, 'wrong', 1, items[2]); applyRapidMark(r, 'skip', 2, items[3]);
  assert.deepEqual([s.teams.A.correct, s.teams.A.wrong, s.cursor, s.prompt], [1, 1, 3, 'Q4']);
  applyRapidUndo(r, items[2]); assert.deepEqual([s.cursor, s.prompt, s.teams.A.log], [2, 'Q3', ['0:c', '1:w']]);
  applyRapidMark(r, 'correct', 2, items[3]);
  applyRapidFinishTurn(r, 200, 'host', 5); assert.equal(s.prompt, undefined); assert.equal(s.cursor, 3);
  applyRapidStart(r, 9, { total: 5, prompt: items[s.cursor] }); assert.equal(s.current, 'B'); assert.equal(s.prompt, 'Q4');
  applyRapidMark(r, 'correct', 3, items[4]); applyRapidMark(r, 'correct', 4, undefined);
  assert.equal(s.prompt, undefined); assert.equal(s.cursor, 5); assert.equal(s.teams.B.correct, 2);
  assert.throws(() => applyRapidUndo(fixtureWithoutLog()), /./);
});
const fixtureWithoutLog = () => { const r = room(); applyRapidStart(r, 0); return r; };

test('spreadsheet import: tab-pasted and CSV, optional header, quotes, clear errors', () => {
  assert.deepEqual(parseRapidSheet('Question\tAnswer\nCapital of France?\tParis\n"Say ""hi"", then bye"\tOk\n'), [{ q: 'Capital of France?', a: 'Paris' }, { q: 'Say "hi", then bye', a: 'Ok' }]);
  assert.deepEqual(parseRapidSheet('2+2?,4\r\n3+3?,6'), [{ q: '2+2?', a: '4' }, { q: '3+3?', a: '6' }]);
  assert.throws(() => parseRapidSheet('Only a question'), /Row 1/);
  assert.throws(() => parseRapidSheet('\n\n'), /No questions/);
  assert.throws(() => parseRapidSheet('"open,a'), /quote/);
  assert.deepEqual(rapidItems({ rapid_x: { items: [{ q: 'a', a: 'b' }] } }, 'x'), [{ q: 'a', a: 'b' }]);
  assert.deepEqual(rapidItems({}, 'x'), []);
});
