import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ART_MEMBERS, ASSET_BASE, COMEBACK_BANNER, DAILY_DOUBLE_BANNER, GAME_BANNER, TIE_ART, WELCOME_ART, bannerForRound, portraitFallback, portraitPath, specialBanner, teamArtMatches, matchOutcome, questionArt, questionResult, TEAM_ART } from '../src/components/visualState.ts';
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

const team = (id: 'A' | 'B', hostPersonaIds: string[]) => ({ id, hostPersonaIds });
test('team art is used only when assigned personas exactly match the illustrated people', () => {
  assert.equal(teamArtMatches(team('A', ['vikalp', 'nikhil'])), true);
  assert.equal(teamArtMatches(team('A', ['nikhil', 'vikalp'])), true);
  assert.equal(teamArtMatches(team('A', ['vikalp', 'dakshita'])), false); // swapped member
  assert.equal(teamArtMatches(team('A', ['vikalp'])), false);
  assert.equal(teamArtMatches(team('A', ['vikalp', 'nikhil', 'sejal'])), false);
  assert.equal(teamArtMatches(team('B', [])), false); // unverifiable
  assert.equal(teamArtMatches(team('B', ['vikalp', 'nikhil'])), false); // A's people on B
  assert.equal(teamArtMatches(team('B', ART_MEMBERS.B)), true);
});
test('banner shown only when its embedded title equals the live round title', () => {
  assert.ok(bannerForRound({ gameType: 'trivia', title: 'Know Your Hosts' }));
  assert.ok(bannerForRound({ gameType: 'jeopardy', title: ' jeopardy ' }));
  assert.equal(bannerForRound({ gameType: 'jeopardy', title: 'Jeopardy 2' }), undefined);
  assert.equal(bannerForRound({ gameType: 'trivia', title: 'Sejal Special' }), undefined);
  assert.equal(bannerForRound({ gameType: 'flags', title: 'Know Your Hosts' }), undefined);
  assert.equal(bannerForRound(null), undefined);
});
const sm = (extra: object = {}) => ({ currentRoundId: 'r', rounds: { r: { gameType: 'jeopardy' } }, comebackUsed: { A: false, B: false }, publicQuestion: null, ...extra }) as never;
test('comeback / daily double come only from control state', () => {
  assert.equal(specialBanner({}, sm({ publicQuestion: { id: 'x', basePoints: 1000 } })), null); // high value / no flag => nothing
  assert.deepEqual(specialBanner({ comebackTeam: 'B' }, sm()), { kind: 'comeback', teamId: 'B' });
  assert.equal(specialBanner({ comebackTeam: 'B' }, sm({ comebackUsed: { A: false, B: true } })), null);
  assert.equal(specialBanner({ comebackTeam: 'B' }, sm({ rounds: { r: { gameType: 'nope' } } })), null);
  assert.deepEqual(specialBanner({ dailyDouble: true }, sm({ publicQuestion: { id: 'q' } })), { kind: 'dailyDouble' });
  assert.equal(specialBanner({ dailyDouble: true }, sm()), null); // no active question
  assert.equal(specialBanner({ dailyDouble: false }, sm({ publicQuestion: { id: 'q' } })), null);
  assert.equal(specialBanner(undefined, sm()), null);
});
test('every referenced asset exists, and each portrait has an SVG fallback', () => {
  const pub = (u: string) => `public${u}`;
  const files = [WELCOME_ART, TIE_ART, COMEBACK_BANNER, DAILY_DOUBLE_BANNER, ...Object.values(GAME_BANNER), ...(['A', 'B'] as const).flatMap(t => Object.values(TEAM_ART(t)))];
  for (const id of ['vikalp', 'dakshita', 'sejal', 'nikhil', 'harshal']) { files.push(portraitPath(id)); assert.ok(existsSync(pub(portraitFallback(id))), `svg fallback ${id}`); }
  for (const f of files) { assert.ok(f.startsWith(ASSET_BASE)); assert.ok(existsSync(pub(f)), `missing ${f}`); }
});
