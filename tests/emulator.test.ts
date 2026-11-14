import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { get, ref, runTransaction, serverTimestamp, set } from 'firebase/database';
import { fixture } from './fixture';
import { applyScore } from '../src/game/scoring';
let env: RulesTestEnvironment;
const enabled=!!process.env.FIREBASE_DATABASE_EMULATOR_HOST;
before(async()=>{if(!enabled)return;env=await initializeTestEnvironment({projectId:'demo-houseparty',database:{rules:await readFile('database.rules.json','utf8')}});});
after(async()=>{if(env)await env.cleanup();});
test('emulator: permissions, race, stale attempts, scoring and refresh', {skip:!enabled}, async()=>{
 await env.clearDatabase();
 await env.withSecurityRulesDisabled(async ctx=>{
  const r=fixture();r.state.rounds={r2:{id:'r2',gameType:'trivia',title:'Round',order:1,config:{}}};r.state.players={alice:{uid:'alice',displayName:'Alice',teamId:'A',joinedAt:1},bob:{uid:'bob',displayName:'Bob',teamId:'B',joinedAt:1}};delete r.buzzers;
  await set(ref(ctx.database()),{hostAllowlist:{host:true},sessions:{room:r},privateQuestions:{room:{secret:{answer:'hidden'}}}});
 });
 const alice=env.authenticatedContext('alice').database(), bob=env.authenticatedContext('bob').database(),host=env.authenticatedContext('host').database(),tv=env.unauthenticatedContext().database();
 await assertSucceeds(get(ref(tv,'sessions/room')));await assertFails(get(ref(alice,'privateQuestions/room')));await assertFails(get(ref(tv,'privateQuestions/room')));await assertSucceeds(get(ref(host,'privateQuestions/room')));
 await assertFails(set(ref(alice,'hostAllowlist/alice'),true));await assertFails(set(ref(alice,'sessions/room/state/teams/A/score'),999));await assertFails(set(ref(alice,'sessions/room/state/players/bob'),{uid:'bob',displayName:'B',teamId:'A',joinedAt:1}));
 await assertFails(set(ref(alice,'sessions/room/state/players/alice'),{uid:'alice',displayName:'A',teamId:'X',joinedAt:1}));
 const win=(db:typeof alice,uid:string,teamId:string,instance='q1')=>runTransaction(ref(db,`sessions/room/buzzers/${instance}/winner`),v=>v===null?{questionInstanceId:instance,playerUid:uid,teamId,committedAt:serverTimestamp()}:undefined,{applyLocally:false});
 const results=await Promise.allSettled([win(alice,'alice','A'),win(bob,'bob','B')]);assert.equal(results.filter(r=>r.status==='fulfilled'&&r.value.committed).length,1);
 const committed=(await get(ref(tv,'sessions/room/buzzers/q1/winner'))).val();assert.ok(['alice','bob'].includes(committed.playerUid));
 await assertFails(set(ref(alice,'sessions/room/buzzers/q1/winner'),{questionInstanceId:'q1',playerUid:'alice',teamId:'A',committedAt:serverTimestamp()}));
 await assertFails(win(alice,'alice','A','stale'));
 const action={id:'score-once',teamId:committed.teamId,reason:'correct' as const};
 for(let i=0;i<2;i++)await assertSucceeds(runTransaction(ref(host,'sessions/room'),r=>{if(r){r.state.scoreEvents??={};r.state.completedQuestionIds??={};applyScore(r,action,'host',123);}return r;},{applyLocally:false}));
 const refreshed=(await get(ref(env.authenticatedContext('returning').database(),'sessions/room'))).val();assert.equal(Object.keys(refreshed.state.scoreEvents).length,1);assert.equal(refreshed.state.phase,'scored');assert.equal(refreshed.state.completedQuestionIds.q,true);assert.equal(refreshed.state.players.alice.teamId,'A');
 await assertFails(win(bob,'bob','B','q2'));
});
test('emulator: roster ownership, round checks, second team after reset, closed phase', {skip:!enabled}, async()=>{
 await env.clearDatabase();
 await env.withSecurityRulesDisabled(async ctx=>{
  const r=fixture();delete r.buzzers;r.state.players={};
  await set(ref(ctx.database()),{hostAllowlist:{host:true},sessions:{room:r}});
 });
 const alice=env.authenticatedContext('alice').database(), bob=env.authenticatedContext('bob').database(), stranger=env.authenticatedContext('stranger').database(), host=env.authenticatedContext('host').database();
 const roster=(uid:string,teamId:string)=>({uid,teamId,displayName:uid,joinedAt:serverTimestamp()});
 await assertSucceeds(set(ref(alice,'sessions/room/state/players/alice'),roster('alice','A')));
 await assertSucceeds(set(ref(bob,'sessions/room/state/players/bob'),roster('bob','B')));
 await assertFails(set(ref(alice,'sessions/room/state/players/alice'),roster('alice','B')));
 const buzz=(db:typeof alice,uid:string,teamId:string,instance:string)=>set(ref(db,`sessions/room/buzzers/${instance}/winner`),{questionInstanceId:instance,playerUid:uid,teamId,committedAt:serverTimestamp()});
 await assertFails(buzz(stranger,'stranger','A','q1'));await assertFails(buzz(alice,'alice','B','q1'));
 await assertSucceeds(buzz(alice,'alice','A','q1'));
 await runTransaction(ref(host,'sessions/room'),r=>{if(r){r.control.attemptedTeams={A:true};r.state.currentQuestionInstanceId='q2';}return r;},{applyLocally:false});
 await assertFails(buzz(alice,'alice','A','q2'));await assertFails(buzz(bob,'bob','B','q1'));await assertSucceeds(buzz(bob,'bob','B','q2'));
 await runTransaction(ref(host,'sessions/room'),r=>{if(r){r.state.currentQuestionInstanceId='q3';r.state.phase='revealed';}return r;},{applyLocally:false});
 await assertFails(buzz(bob,'bob','B','q3'));
 await set(ref(host,'sessions/room/state/phase'),'buzzing');await set(ref(host,'sessions/room/state/currentRoundId'),'other');await assertFails(buzz(bob,'bob','B','q3'));
 await assertFails(set(ref(alice,'sessions/new/state/players/alice'),roster('alice','A')));
});

test('emulator: multi-round score/card/undo ledger survives fresh clients and transaction retries', {skip:!enabled}, async()=>{
 const { applyStartRound, applyDeclareComeback, applyShowQuestion, commitSessionChange } = await import('../src/game/session');
 const { normalize } = await import('../src/game/model');
 const r=fixture(); delete r.buzzers;
 r.state.roundOrder=['trivia','jeopardy'];
 r.state.rounds={trivia:{id:'trivia',gameType:'trivia',title:'Dummy trivia',order:0,config:{}},jeopardy:{id:'jeopardy',gameType:'jeopardy',title:'Dummy board',order:1,config:{}}};
 await env.withSecurityRulesDisabled(async ctx=>{
  await set(ref(ctx.database(),'hostAllowlist/host'),true);
  await set(ref(ctx.database(),'sessions/mechanics'),r);
 });
 const host=env.authenticatedContext('host').database();
 await get(ref(host,'sessions/mechanics'));
 const change=(fn:(r:ReturnType<typeof fixture>)=>void)=>commitSessionChange(ref(host,'sessions/mechanics'),fn);
 await change(r=>{
  applyStartRound(r,'trivia');
  applyShowQuestion(r,{id:'dummy-trivia',roundId:'trivia',basePoints:100,prompt:'Dummy',answer:'Dummy'},'dummy-first');
  r.state.phase='buzzing';applyScore(r,{id:'trivia-score',teamId:'A',reason:'correct',manualAward:true},'host',1);
 });
 await change(r=>{
  applyStartRound(r,'jeopardy');applyDeclareComeback(r,'A');
  applyShowQuestion(r,{id:'dummy-j400',roundId:'jeopardy',category:'Dummy',basePoints:400,prompt:'Dummy',answer:'Dummy'},'dummy-card');
  r.state.phase='buzzing';applyScore(r,{id:'card-score',teamId:'A',reason:'correct',manualAward:true},'host',2);
 });
 await change(r=>{applyScore(r,{id:'card-score',teamId:'A',reason:'correct'},'host',3);applyStartRound(r,'trivia');});
 const undo={id:'card-undo',teamId:'A' as const,reason:'undo' as const,reversesEventId:'card-score'};
 await change(r=>applyScore(r,undo,'host',4));await change(r=>applyScore(r,undo,'host',5));
 const fresh=env.unauthenticatedContext().database();
 const recovered=normalize((await get(ref(fresh,'sessions/mechanics'))).val());
 assert.equal(recovered.state.teams.A.score,100);assert.equal(recovered.state.comebackUsed.A,true);
 assert.equal(recovered.state.completedQuestionIds['dummy-j400'],true);
 assert.equal(recovered.state.scoreEvents['card-undo'].roundId,'jeopardy');
 assert.equal(Object.keys(recovered.state.scoreEvents).length,3);
 await change(r=>applyStartRound(r,'jeopardy'));
 await assert.rejects(change(r=>applyShowQuestion(r,{id:'dummy-j400',roundId:'jeopardy',basePoints:400,prompt:'Dummy',answer:'Dummy'},'repeat')),/unavailable/);
 assert.equal((await get(ref(fresh,'sessions/mechanics/state/teams/A/score'))).val(),100);
});

test('emulator: lobby buzzer test is per-guest, lobby-only and team-bound', {skip:!enabled}, async()=>{
 await env.clearDatabase();
 await env.withSecurityRulesDisabled(async ctx=>{
  const r=fixture();r.state.screenId='lobby';r.state.players={alice:{uid:'alice',displayName:'Alice',teamId:'A',joinedAt:1},bob:{uid:'bob',displayName:'Bob',teamId:'B',joinedAt:1}};delete r.buzzers;
  await set(ref(ctx.database()),{sessions:{room:r}});
 });
 const alice=env.authenticatedContext('alice').database(),carol=env.authenticatedContext('carol').database(),tv=env.unauthenticatedContext().database();
 const test=(db:typeof alice,uid:string,teamId:string)=>set(ref(db,`lobbyTests/room/${uid}`),{teamId,committedAt:serverTimestamp()});
 await assertSucceeds(test(alice,'alice','A'));await assertSucceeds(test(alice,'alice','A')); // repeatable
 await assertFails(test(alice,'alice','B')); // wrong team
 await assertFails(test(alice,'bob','B')); // someone else's slot
 await assertFails(test(carol,'carol','A')); // not a joined player
 await assertFails(set(ref(alice,'lobbyTests/room/alice'),{teamId:'A',committedAt:5})); // client timestamp
 await assertSucceeds(get(ref(tv,'lobbyTests/room/alice')));
 await env.withSecurityRulesDisabled(async ctx=>{await set(ref(ctx.database(),'sessions/room/control/matchStarted'),true);});
 await assertFails(test(alice,'alice','A')); // match started
});

test('emulator: question pictures are host-write, public-read, size/type checked', {skip:!enabled}, async()=>{
 await env.clearDatabase();
 await env.withSecurityRulesDisabled(async ctx=>{await set(ref(ctx.database()),{hostAllowlist:{host:true}});});
 const host=env.authenticatedContext('host').database(),alice=env.authenticatedContext('alice').database(),tv=env.unauthenticatedContext().database();
 const img={questionId:'q1',data:'data:image/jpeg;base64,AAAA'};
 await assertSucceeds(set(ref(host,'questionImages/room'),img));
 await assertSucceeds(get(ref(tv,'questionImages/room')));
 await assertFails(set(ref(alice,'questionImages/room'),img));
 await assertFails(set(ref(host,'questionImages/room'),{questionId:'q1',data:'javascript:alert(1)'}));
 await assertFails(set(ref(host,'questionImages/room'),{questionId:'q1',data:'data:image/jpeg;base64,'+'A'.repeat(460000)}));
});
