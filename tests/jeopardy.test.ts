import assert from 'node:assert/strict';
import test from 'node:test';
import { applyBackToBoard, applyJeopardyJudge, applyRevealHint, applySetPicker, applyShowQuestion, applyStartRound, validateQuestion } from '../src/game';
import { fixture } from './fixture';

const q = (id: string, points: number, extra = {}) => validateQuestion({ id, roundId: 'g', prompt: 'Who am I?', answer: 'Secret answer', basePoints: points, category: 'Cat', ...extra });
function board() {
  const r = fixture();
  r.state.roundOrder = ['g']; r.state.rounds = { g: { id: 'g', order: 0, title: 'Jeopardy', gameType: 'jeopardy', config: {} } };
  applyStartRound(r, 'g'); return r;
}
const judge = (r: ReturnType<typeof board>, p: ReturnType<typeof q>, id: string, teamId: 'A' | 'B', reason: 'correct' | 'incorrect', points?: number) =>
  applyJeopardyJudge(r, p, { id, teamId, reason, ...(points === undefined ? {} : { points }) }, 'host', 1);

test('picker answers first; correct scores, reveals answer and returns to the board with the other team picking', () => {
  const r = board(), p = q('t1', 200);
  applyShowQuestion(r, p, 'i1');
  assert.equal(r.control.jeopardy!.turn, 'A');
  assert.equal(JSON.stringify(r.state).includes('Secret answer'), false);
  assert.throws(() => judge(r, p, 'x', 'B', 'correct'), /not that team/);
  judge(r, p, 'a1', 'A', 'correct', 200);
  assert.equal(r.state.teams.A.score, 200); assert.equal(r.state.phase, 'scored'); assert.equal(r.state.revealedAnswer, 'Secret answer');
  judge(r, p, 'a1', 'A', 'correct', 200); assert.equal(r.state.teams.A.score, 200); // idempotent retry
  applyBackToBoard(r);
  assert.equal(r.state.publicQuestion, null); assert.equal(r.state.phase, 'idle'); assert.equal(r.control.jeopardy!.picker, 'B');
  assert.deepEqual(r.control.jeopardy!.results!.t1, { A: 200 }); assert.equal(r.state.completedQuestionIds.t1, true);
});

test('wrong passes to the other team who can earn host-chosen (half) points; both wrong discards and reveals', () => {
  const r = board(), p = q('t2', 400);
  applyShowQuestion(r, p, 'i2');
  judge(r, p, 'w1', 'A', 'incorrect');
  assert.equal(r.state.phase, 'locked'); assert.equal(r.control.passedTo, 'B'); assert.equal(r.state.revealedAnswer, undefined);
  assert.throws(() => judge(r, p, 'w-bad', 'A', 'correct'), /not that team/);
  judge(r, p, 'w2', 'B', 'correct', 200);
  assert.equal(r.state.teams.B.score, 1200); assert.equal(r.state.teams.A.score, 0); assert.equal(r.state.revealedAnswer, 'Secret answer');
  applyBackToBoard(r); assert.deepEqual(r.control.jeopardy!.results!.t2, { A: 0, B: 200 });

  const p3 = q('t3', 100); applyShowQuestion(r, p3, 'i3');
  judge(r, p3, 'z1', 'B', 'incorrect'); judge(r, p3, 'z2', 'A', 'incorrect');
  assert.equal(r.state.phase, 'scored'); assert.equal(r.state.revealedAnswer, 'Secret answer');
  assert.equal(r.state.teams.A.score + r.state.teams.B.score, 1200);
  applyBackToBoard(r); assert.equal(r.control.jeopardy!.picker, 'A');
  assert.throws(() => applyShowQuestion(r, p3, 'again'), /unavailable/);
});

test('hints reveal one at a time, publicly only as shown', () => {
  const r = board(), p = q('t4', 300, { kind: 'hints', hints: ['one', 'two', 'three', 'four'] });
  applyShowQuestion(r, p, 'i4');
  assert.equal(r.control.jeopardy!.hintTotal, 4); assert.deepEqual(r.control.jeopardy!.hints, []);
  applyRevealHint(r, p, 0); applyRevealHint(r, p, 0); assert.deepEqual(r.control.jeopardy!.hints, ['one']);
  assert.throws(() => applyRevealHint(r, p, 2), /No more hints/);
  applyRevealHint(r, p, 1); assert.equal(JSON.stringify(r.state).includes('three'), false);
  assert.equal(JSON.stringify(r.control).includes('three'), false);
});

test('picker can be swapped between tiles only, and back-to-board needs a settled tile', () => {
  const r = board(), p = q('t5', 100);
  applySetPicker(r, 'B'); applyShowQuestion(r, p, 'i5'); assert.equal(r.control.jeopardy!.turn, 'B');
  assert.throws(() => applySetPicker(r, 'A'), /open question/); assert.throws(() => applyBackToBoard(r), /Finish/);
});

test('validateQuestion rejects bad hints and kinds', () => {
  assert.throws(() => q('bad', 100, { kind: 'video' }), /Invalid kind/);
  assert.throws(() => q('bad', 100, { hints: [1] }), /Invalid hints/);
  assert.equal(q('ok', 100, { hints: ['a', ' ', 'b'] }).hints!.length, 2);
});

import { mergeColumnNames, savedColumnNames } from '../src/game';
test('column names without questions survive saving a tile and reloading', () => {
  const bank = { jcols_r: { names: ['Flags', 'Memes', 'Characters', 'Cartoons', ''] } };
  assert.deepEqual(savedColumnNames(bank, 'r'), ['Flags', 'Memes', 'Characters', 'Cartoons', '']);
  assert.deepEqual(savedColumnNames({}, 'r'), ['', '', '', '', '']);
  // after one tile is saved, only column 0 has a question-backed name; the others must not blank out
  assert.deepEqual(mergeColumnNames(['Flags', '', '', '', ''], ['Flags', 'Memes', 'Characters', 'Cartoons', 'Movies']), ['Flags', 'Memes', 'Characters', 'Cartoons', 'Movies']);
  assert.deepEqual(mergeColumnNames(['Flags!', '', '', '', ''], ['Flags', '', '', '', '']), ['Flags!', '', '', '', '']);
});
