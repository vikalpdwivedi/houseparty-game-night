/** Plain-language "what is happening / what to do next" for the host, derived only from live state. Pure so it can be tested. */
import { questionResult } from '../components/visualState';
import type { UiSession } from '../components/liveSession';
import { STAGED_REVEAL } from '../game/session';

export interface Guide { tone: 'start' | 'act' | 'wait' | 'done'; title: string; hint: string }

export function hostGuide(s: UiSession, questionCount: number): Guide {
  const m = s.match, c = s.record.control, round = m.currentRoundId ? m.rounds[m.currentRoundId] : null, q = m.publicQuestion;
  const team = (id: 'A' | 'B') => m.teams[id].name;
  if (!round) return { tone: 'start', title: 'Choose a game to start', hint: 'Tap one of the games below. The TV will show how that game works.' };
  if (!q) {
    if (!questionCount) return { tone: 'act', title: `${round.title} has no questions yet`, hint: 'Open the Questions tab and add some, then come back here.' };
    return { tone: 'act', title: `Ready to play ${round.title}`, hint: 'The TV is showing the rules. Pick a question below when everyone is ready.' };
  }
  const staged = STAGED_REVEAL.has(round.gameType) && !q.prompt;
  if (m.phase === 'question') return staged
    ? { tone: 'act', title: 'Question picked — the TV is teasing it', hint: 'Press “Show question & open buzzers” when everyone is ready.' }
    : { tone: 'act', title: 'Question is on the TV', hint: 'Press “Open buzzers” to let teams buzz in.' };
  if (c.passedTo) return { tone: 'act', title: `${team(c.passedTo)} gets a second chance`, hint: 'Listen to their answer, then mark it correct or wrong.' };
  if (m.phase === 'buzzing' || m.phase === 'revealed' || m.phase === 'locked') {
    const w = s.buzz.winner;
    if (w) return { tone: 'act', title: `${team(w.teamId)} buzzed first${m.players[w.playerUid] ? ` (${m.players[w.playerUid].displayName})` : ''}`, hint: 'Listen to their answer, then mark it correct or wrong.' };
    if (m.phase === 'buzzing') return { tone: 'wait', title: 'Buzzers are open', hint: 'Waiting for a team to buzz in…' };
    return { tone: 'wait', title: 'Question paused', hint: 'Re-open the buzzers under “More controls”, or close the question.' };
  }
  // scored
  const r = questionResult(m);
  const done = r ? (r.reason === 'correct' ? `${team(r.teamId)} scored +${r.delta}` : 'Nobody scored on that one') : 'Question finished';
  return { tone: 'done', title: done, hint: 'Show the answer on the TV if you like, then pick the next question.' };
}
