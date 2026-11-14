import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture';
import { applyStartRound, applyShowQuestion, applyOpenBuzzers } from '../src/game/session';
import { applyScore } from '../src/game/scoring';

function match(gameType: string) {
  const r = fixture();
  r.state.roundOrder = ['g']; r.state.rounds = { g: { id: 'g', order: 0, title: 'g', gameType, config: {} } };
  applyStartRound(r, 'g');
  const q = { id: 'q-1', roundId: 'g', basePoints: 100, prompt: 'Secret prompt', answer: 'ans', subjectHostId: 'vikalp' };
  applyShowQuestion(r, q, 'inst-1');
  return { r, q };
}
const buzz = (r: ReturnType<typeof fixture>, team: 'A' | 'B') => { r.buzzers = { 'inst-1': { winner: { questionInstanceId: 'inst-1', teamId: team, playerUid: 'p' } } }; };

test('staged games hide the prompt until buzzers open', () => {
  for (const type of ['trivia', 'photo']) {
    const { r, q } = match(type);
    assert.equal(r.state.publicQuestion!.prompt, '');
    applyOpenBuzzers(r, q);
    assert.equal(r.state.publicQuestion!.prompt, 'Secret prompt'); assert.equal(r.state.phase, 'buzzing');
  }
  const { r } = match('jeopardy'); assert.equal(r.state.publicQuestion!.prompt, 'Secret prompt');
});

test('correct first buzz gets full points, no penalty for wrong, second team gets host-chosen points', () => {
  const { r, q } = match('trivia'); applyOpenBuzzers(r, q); buzz(r, 'A');
  applyScore(r, { id: 'w1', teamId: 'A', reason: 'incorrect' }, 'host', 1);
  assert.equal(r.state.teams.A.score, 0); assert.equal(r.control.passedTo, 'B'); assert.equal(r.state.phase, 'locked');
  assert.throws(() => applyScore(r, { id: 'c-a', teamId: 'A', reason: 'correct' }, 'host', 2));
  applyScore(r, { id: 'c1', teamId: 'B', reason: 'correct', points: 50 }, 'host', 3);
  assert.equal(r.state.teams.B.score, 1050); assert.equal(r.state.phase, 'scored'); assert.equal(r.control.passedTo, undefined);
  applyScore(r, { id: 'c1', teamId: 'B', reason: 'correct', points: 50 }, 'host', 4); // idempotent retry
  assert.equal(r.state.teams.B.score, 1050);
});

test('both teams wrong ends the question with no points; first-team correct pays full', () => {
  const { r, q } = match('photo'); applyOpenBuzzers(r, q); buzz(r, 'B');
  applyScore(r, { id: 'w1', teamId: 'B', reason: 'incorrect' }, 'host', 1);
  assert.equal(r.control.passedTo, 'A');
  applyScore(r, { id: 'w2', teamId: 'A', reason: 'incorrect' }, 'host', 2);
  assert.equal(r.state.phase, 'scored'); assert.equal(r.state.completedQuestionIds['q-1'], true);
  assert.deepEqual([r.state.teams.A.score, r.state.teams.B.score], [0, 1000]);
  const m = match('trivia'); applyOpenBuzzers(m.r, m.q); buzz(m.r, 'A');
  applyScore(m.r, { id: 'c', teamId: 'A', reason: 'correct' }, 'host', 1);
  assert.equal(m.r.state.teams.A.score, 100);
});
