import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture';
import { applyStartRound, applyShowQuestion, applyDeclareComeback } from '../src/game/session';
import { applyScore } from '../src/game/scoring';
import { canUseComeback, normalize } from '../src/game/model';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JeopardyBoard } from '../src/components/games';
import { toUi, boardOf } from '../src/components/liveSession';

function match() {
  const r = fixture();
  r.state.roundOrder = ['trivia', 'jeopardy', 'flags', 'jeopardy2'];
  r.state.rounds = Object.fromEntries(r.state.roundOrder.map((id, order) => [id, {
    id, order, title: id, gameType: id === 'jeopardy2' ? 'jeopardy' : id, config: {},
  }]));
  return r;
}
const question = (roundId: string, points = 100, id = `${roundId}-${points}`) => ({
  id, roundId, basePoints: points, category: 'Dummy category', prompt: 'Dummy prompt', answer: 'Dummy answer',
});
function answer(r: ReturnType<typeof match>, id: string, reason: 'correct' | 'incorrect' = 'correct') {
  r.state.phase = 'buzzing';
  applyScore(r, { id, teamId: 'A', reason, manualAward: true }, 'host', 1);
}

test('Jeopardy: four categories, 100–400 selection, completed guards and exact points', () => {
  const r = match();
  const tiles = ['Dummy A','Dummy B','Dummy C','Dummy D'].flatMap((category, c) =>
    [100,200,300,400].map(points => ({id:`j-${c}-${points}`,category,points})));
  r.state.rounds.jeopardy.config = { tiles };
  applyStartRound(r, 'jeopardy');
  assert.deepEqual(boardOf(r.state, 'jeopardy').categories, ['Dummy A','Dummy B','Dummy C','Dummy D']);
  assert.deepEqual(boardOf(r.state, 'jeopardy').points, [100,200,300,400]);
  for (const tile of tiles) {
    applyShowQuestion(r, {...question('jeopardy', tile.points, tile.id), category:tile.category}, tile.id);
    assert.equal(r.state.publicQuestion?.category, tile.category);
    assert.equal('answer' in r.state.publicQuestion!, false);
    answer(r, `score-${tile.id}`);
    assert.equal(r.state.completedQuestionIds[tile.id], true);
    assert.throws(() => applyShowQuestion(r, question('jeopardy', tile.points, tile.id), 'retry'), /unavailable/);
  }
  assert.equal(r.state.teams.A.score, 4000);
});

test('central totals and completion survive round changes, repeated game types and refresh', () => {
  let r = match();
  for (const [i, round] of r.state.roundOrder.entries()) {
    applyStartRound(r, round);
    applyShowQuestion(r, question(round, 100 * (i+1)), `instance-${i}`);
    answer(r, `score-${i}`);
    r = normalize(JSON.parse(JSON.stringify(r)));
  }
  assert.equal(r.state.teams.A.score, 1000);
  applyStartRound(r, 'jeopardy');
  assert.equal(r.state.teams.A.score, 1000);
  assert.equal(Object.keys(r.state.scoreEvents).length, 4);
  assert.throws(() => applyShowQuestion(r, question('jeopardy', 200), 'repeat'), /unavailable/);
  assert.throws(() => applyShowQuestion(r, question('flags'), 'wrong-round'), /unavailable/);
});

test('Comeback: timing, deficit boundaries, disabled policy and once per match', () => {
  const r = match();
  applyStartRound(r, 'trivia'); assert.equal(canUseComeback(r,'A'),false);
  assert.throws(() => applyDeclareComeback(r,'A'));
  applyStartRound(r, 'jeopardy2');
  r.state.teams.A.score = 701; assert.equal(canUseComeback(r,'A'),false);
  r.state.teams.A.score = 700; assert.equal(canUseComeback(r,'A'),true);
  r.state.teams.B.score = 2000; r.state.teams.A.score = 1500;
  assert.equal(canUseComeback(r,'A'),false); // 500 deficit, only 25%
  r.state.teams.A.score = 1400; assert.equal(canUseComeback(r,'A'),true);
  r.control.comebackPolicy.enabled = false; assert.equal(canUseComeback(r,'A'),false);
  r.control.comebackPolicy.enabled = true;
  applyDeclareComeback(r,'A'); assert.throws(() => applyDeclareComeback(r,'A'));
  applyShowQuestion(r,question('jeopardy2',400),'card');
  assert.deepEqual(r.state.publicQuestion?.eligibleTeams,['A']);
  assert.throws(() => applyDeclareComeback(r,'B'));
  answer(r,'card-score'); assert.equal(r.state.teams.A.score,2100);
  assert.equal(r.state.comebackUsed.A,true);
  applyStartRound(r,'flags'); applyStartRound(r,'jeopardy2');
  r.state.teams.B.score = 10000; assert.equal(canUseComeback(r,'A'),false);
});

test('Comeback rewards cap at +300; wrong consumes card with normal optional penalty; no stacking', () => {
  for (const points of [100,200,300,400]) {
    const r = match(); applyStartRound(r,'jeopardy2'); applyDeclareComeback(r,'A');
    assert.throws(() => applyShowQuestion(r,question('jeopardy2',points),'dd',true), /stack/);
    applyShowQuestion(r,question('jeopardy2',points),'card'); answer(r,'correct');
    assert.equal(r.state.teams.A.score,points + Math.min(points,300));
  }
  {
    const r = match(); applyStartRound(r,'jeopardy2'); applyDeclareComeback(r,'A');
    applyShowQuestion(r,question('jeopardy2',400),'wrong'); r.state.phase='buzzing';
    applyScore(r,{id:'wrong',teamId:'A',reason:'incorrect',manualAward:true},'host',1);
    assert.equal(r.state.teams.A.score,0);
    assert.equal(r.state.comebackUsed.A,true); assert.equal(r.state.phase,'scored');
    assert.equal(r.state.completedQuestionIds['jeopardy2-400'],true);
  }
  const r=match(); applyStartRound(r,'jeopardy');
  applyShowQuestion(r,question('jeopardy',400),'dd',true); answer(r,'dd-score');
  assert.equal(r.state.teams.A.score,800); assert.equal(r.state.comebackUsed.A,false);
});

test('undo after round navigation preserves original ledger context and survives retries/refresh', () => {
  let r=match(); applyStartRound(r,'jeopardy2'); applyDeclareComeback(r,'A');
  applyShowQuestion(r,question('jeopardy2',400),'card-instance'); answer(r,'original');
  applyStartRound(r,'trivia');
  const undo = {id:'undo',teamId:'A' as const,reason:'undo' as const,reversesEventId:'original'};
  applyScore(r,undo,'host',2); r=normalize(JSON.parse(JSON.stringify(r)));
  applyScore(r,undo,'host',3);
  applyScore(r,{id:'original',teamId:'A',reason:'correct'},'host',4);
  assert.equal(r.state.teams.A.score,0);
  assert.equal(r.state.scoreEvents.undo.roundId,'jeopardy2');
  assert.equal(r.state.scoreEvents.undo.questionInstanceId,'card-instance');
  assert.equal(r.state.comebackUsed.A,true); assert.equal(r.state.completedQuestionIds['jeopardy2-400'],true);
  assert.throws(() => applyScore(r,{...undo,id:'undo-again'},'host',5));
});

test('rendered Jeopardy board disables completed tiles and TV selection', () => {
  const r=match(); applyStartRound(r,'jeopardy');
  r.state.rounds.jeopardy.config={tiles:[{id:'done',category:'Dummy',points:100},{id:'open',category:'Dummy',points:200}]};
  r.state.completedQuestionIds.done=true;
  const host=renderToStaticMarkup(createElement(JeopardyBoard,{s:toUi(r),onPick:()=>{}}));
  assert.match(host, /<button disabled="" class="jtile done"[^>]*>.*no points.*<\/button>/);
  assert.match(host, /<button class="jtile "[^>]*><span class="jpts">200<\/span><\/button>/);
  const tv=renderToStaticMarkup(createElement(JeopardyBoard,{s:toUi(r)}));
  assert.equal((tv.match(/disabled=""/g)??[]).length,2);
});

import { validateQuestion } from '../src/game/questions';
test('question pictures: only small image data URLs are accepted and never reach the public projection', async () => {
  const { publicQuestion } = await import('../src/game/questions');
  const base = { id: 'q', roundId: 'r', prompt: 'Which flag?', answer: 'India', basePoints: 100 };
  const ok = validateQuestion({ ...base, imageData: 'data:image/jpeg;base64,AAAA' });
  assert.equal(ok.imageData, 'data:image/jpeg;base64,AAAA');
  assert.equal('imageData' in publicQuestion(ok), false);
  assert.throws(() => validateQuestion({ ...base, imageData: 'data:text/html;base64,AAAA' }));
  assert.throws(() => validateQuestion({ ...base, imageData: 'data:image/jpeg;base64,' + 'A'.repeat(460000) }));
  assert.equal(validateQuestion({ ...base, imageData: '' }).imageData, undefined);
});
