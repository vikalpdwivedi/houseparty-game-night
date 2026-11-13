import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyScore } from '../src/game/scoring';
import { canUseComeback, normalize } from '../src/game/model';
import { fixture } from './fixture';
import { parseImport, publicQuestion, validateQuestion } from '../src/game/questions';
test('atomic score reducer is idempotent; undo compensates only once', () => {
 const r=fixture(); const a={id:'event',teamId:'A' as const,reason:'correct' as const}; applyScore(r,a,'host',1); applyScore(r,a,'host',2); assert.equal(r.state.teams.A.score,500); assert.equal(Object.keys(r.state.scoreEvents).length,1);
 applyScore(r,{id:'undo',teamId:'A',reason:'undo',reversesEventId:'event'},'host',3); assert.equal(r.state.teams.A.score,0);
 assert.throws(()=>applyScore(r,{id:'undo2',teamId:'A',reason:'undo',reversesEventId:'event'},'host',4));
});
test('comeback eligibility, capped extra, consumption, and no stacking',()=>{
 const r=fixture(); assert.equal(canUseComeback(r,'A'),true); assert.equal(canUseComeback(r,'B'),false);r.control.comebackTeam='A';applyScore(r,{id:'card',teamId:'A',reason:'correct'},'host',1);assert.equal(r.state.teams.A.score,800);assert.equal(r.state.comebackUsed.A,true);
 const wrong=fixture();wrong.control.comebackTeam='A';applyScore(wrong,{id:'wrong',teamId:'A',reason:'incorrect'},'host',1);assert.equal(wrong.state.teams.A.score,-500);assert.equal(wrong.state.comebackUsed.A,true);
 const stacked=fixture();stacked.control.comebackTeam='A';stacked.control.dailyDouble=true;assert.throws(()=>applyScore(stacked,{id:'bad',teamId:'A',reason:'correct'},'host',1));
});
test('second attempt may not score same team twice; winner required',()=>{
 const r=fixture();assert.throws(()=>applyScore(r,{id:'bad',teamId:'B',reason:'correct'},'host',1));applyScore(r,{id:'wrong',teamId:'A',reason:'incorrect'},'host',1);r.state.phase='buzzing';assert.throws(()=>applyScore(r,{id:'again',teamId:'A',reason:'correct'},'host',2));
});
test('validated import and explicit public projection never include answers or unknown fields',()=>{
 const q=validateQuestion({id:'q',roundId:'r',prompt:'Test',answer:'Secret',basePoints:100,secret:'do not copy'});assert.equal('answer' in publicQuestion(q),false);assert.equal('secret' in publicQuestion(q),false);
 const rows=parseImport('id,roundId,prompt,answer,basePoints\nq,r,"Hello, world","Line 1\nLine 2",100','csv');assert.equal(rows[0].answer,'Line 1\nLine 2');assert.throws(()=>parseImport(JSON.stringify([q,q]),'json'));assert.throws(()=>validateQuestion({...q,basePoints:-1}));
});
test('RTDB omitted nulls and empty collections recover the shared contract',()=>{
 const r=fixture();const raw=JSON.parse(JSON.stringify(r));delete raw.state.currentRoundId;delete raw.state.currentQuestionInstanceId;delete raw.state.publicQuestion;delete raw.state.players;delete raw.state.scoreEvents;raw.state.rounds={r:{id:'r',gameType:'trivia',title:'Round',order:0}};
 const result=normalize(raw);assert.equal(result.state.currentRoundId,null);assert.equal(result.state.currentQuestionInstanceId,null);assert.equal(result.state.publicQuestion,null);assert.deepEqual(result.state.players,{});assert.deepEqual(result.state.rounds.r.config,{});
});
