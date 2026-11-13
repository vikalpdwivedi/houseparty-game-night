import { DEFAULT_COMEBACK, normalize, type SessionRecord } from '../src/game/model';
export function fixture(): SessionRecord {
  return normalize({ state: { sessionId: 'room', screenId: 'game', phase: 'buzzing', currentRoundId: 'r2', currentQuestionInstanceId: 'q1', publicQuestion: { id: 'q', roundId: 'r2', prompt: 'Public', basePoints: 500, eligibleTeams: ['A','B'] }, teams: { A: { id:'A',name:'A',score:0,memberIds:[],hostPersonaIds:[] }, B:{id:'B',name:'B',score:1000,memberIds:[],hostPersonaIds:[]} }, players:{},roundOrder:['r1','r2'],rounds:{},completedQuestionIds:{},scoreEvents:{},comebackUsed:{A:false,B:false},version:1,updatedAt:0 }, control:{comebackPolicy:{...DEFAULT_COMEBACK}}, buzzers:{q1:{winner:{questionInstanceId:'q1',teamId:'A',playerUid:'alice'}}} });
}
