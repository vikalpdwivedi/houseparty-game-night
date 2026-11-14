import test from 'node:test';
import assert from 'node:assert/strict';
import { matchOutcome, questionArt, questionResult, TEAM_ART } from '../src/components/visualState.ts';
import type { ScoreEvent } from '../src/shared/types.ts';

const ev = (id: string, teamId: 'A' | 'B', reason: ScoreEvent['reason'], createdAt: number, extra: Partial<ScoreEvent> = {}): ScoreEvent =>
  ({ id, roundId: 'r', questionInstanceId: 'q1', teamId, reason, basePoints: 100, multiplier: 1, delta: 100, createdAt, createdBy: 'h', ...extra });
const teams = (a: number, b: number) => ({ teams: { A: { score: a }, B: { score: b } } }) as never;
const base = (events: ScoreEvent[], phase: string) => ({ currentQuestionInstanceId: 'q1', phase, publicQuestion: { id: 'x' }, scoreEvents: Object.fromEntries(events.map(e => [e.id, e])) }) as never;

test('outcome follows scores, not a hardcoded team', () => {
  assert.deepEqual(matchOutcome(teams(100, 300)), { tie: false, winner: 'B' });
  assert.deepEqual(matchOutcome(teams(500, 300)), { tie: false, winner: 'A' });
  assert.deepEqual(matchOutcome(teams(0, 0)), { tie: true, winner: null });
  assert.deepEqual(matchOutcome(teams(-100, -200)), { tie: false, winner: 'A' });
});
test('team art paths map each team to its own files', () => {
  assert.match(TEAM_ART('A').winner, /team_a_wins/); assert.match(TEAM_ART('B').buzzed, /team_b_buzzed_first/);
});
test('buzz winner shows buzzed art; waiting shows thinking; none otherwise', () => {
  assert.deepEqual(questionArt(base([], 'locked'), 'B', true), { kind: 'buzzed', teamId: 'B' });
  assert.deepEqual(questionArt(base([], 'buzzing'), null, true), { kind: 'waiting' });
  assert.deepEqual(questionArt(base([], 'buzzing'), null, false), { kind: 'none' });
});
test('result art uses the scored team and outcome; wrong never shows correct art', () => {
  assert.deepEqual(questionArt(base([ev('e1', 'A', 'incorrect', 1, { delta: -100 })], 'locked'), 'A', true), { kind: 'result', teamId: 'A', correct: false });
  assert.deepEqual(questionArt(base([ev('e1', 'A', 'correct', 1)], 'scored'), 'A', true), { kind: 'result', teamId: 'A', correct: true });
});
test('a wrong answer by A does not hide B buzzing in afterwards', () => {
  assert.deepEqual(questionArt(base([ev('e1', 'A', 'incorrect', 1, { delta: -100 })], 'buzzing'), 'B', true), { kind: 'buzzed', teamId: 'B' });
});
test('undone events and other question instances are ignored', () => {
  const e1 = ev('e1', 'A', 'correct', 1), undo = ev('u1', 'A', 'undo', 2, { reversesEventId: 'e1', delta: -100 });
  assert.equal(questionResult(base([e1, undo], 'locked')), null);
  assert.equal(questionResult(base([ev('e2', 'A', 'correct', 1, { questionInstanceId: 'other' })], 'scored')), null);
});
