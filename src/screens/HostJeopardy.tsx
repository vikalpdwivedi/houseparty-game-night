import { useEffect, useState } from 'react';
import { JeopardyBoard } from '../components/games';
import type { UiSession } from '../components/liveSession';
import { setScreen, backToBoard, finishQuestion, judgeJeopardy, revealAnswer, revealHint, setPicker, showQuestion, type PrivateQuestion } from '../game';
import type { TeamId } from '../shared/types';
import type { useRun } from './hostShared';

type Runner = Pick<ReturnType<typeof useRun>, 'run' | 'idFor'>;
const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');

/** Host controls for the turn-based Jeopardy board: pick tile → judge → back to board. */
export function JeopardyLive({ sid, s, bank, run, idFor }: { sid: string; s: UiSession; bank: Record<string, PrivateQuestion> } & Runner) {
  const m = s.match, c = s.record.control, j = c.jeopardy ?? {}, q = m.publicQuestion, priv = q ? bank[q.id] : undefined;
  const instance = m.currentQuestionInstanceId ?? '';
  const picker = j.picker ?? 'A', turn: TeamId | null = q && (m.phase === 'question' || m.phase === 'locked') ? c.passedTo ?? j.turn ?? null : null;
  const full = q?.basePoints ?? 0, half = Math.round(full / 2);
  const [pts, setPts] = useState(full);
  // First try defaults to full points; a second chance after a miss defaults to half. Sejal can change either.
  const key = `${q?.id}:${c.passedTo ?? 'first'}`, suggested = c.passedTo ? half : full;
  useEffect(() => { setPts(suggested); }, [key, suggested]);
  const total = j.hintTotal ?? 0, shown = j.hints?.length ?? 0;
  const left = s.board.tiles.filter(t => !m.completedQuestionIds[t.id]).length;

  const judge = (teamId: TeamId, reason: 'correct' | 'incorrect') => {
    const k = `${reason}:${teamId}:${instance}`;
    run(() => judgeJeopardy(sid, { id: idFor(k), teamId, reason, ...(reason === 'correct' ? { points: pts } : {}) }), k);
  };

  if (!q) return (<>
    {left === 0 && s.board.tiles.length > 0
      ? <p className="guide-done">🎉 Every tile has been played. Pick the next game above, or finish the match under “More controls”.</p>
      : <>
        <div className="picker-row"><span>Who picks next?</span>{(['A', 'B'] as TeamId[]).map(t =>
          <button key={t} className={picker === t ? 'on' : ''} onClick={() => picker !== t && run(() => setPicker(sid, t))}>{m.teams[t].name}</button>)}</div>
        {m.screenId !== 'game' && <button className="big go" onClick={() => run(() => setScreen(sid, 'game'))}>📺 Show the board on the TV</button>}
        <h4 className="step-title">Tap the tile the team chose</h4>
      </>}
    <JeopardyBoard s={s} onPick={tid => bank[tid] && run(() => showQuestion(sid, tid))} />
  </>);

  return (<>
    <div className="now-q">
      <p className="now-meta">{q.category} · {q.basePoints} points</p>
      <p className="now-prompt">{priv?.prompt ?? q.prompt}</p>
      {(priv?.imageData ?? priv?.imageUrl) && <img className="now-img" src={priv?.imageData ?? priv?.imageUrl} alt="" />}
      <p className="now-answer">Answer <small>(only you can see this)</small>: <b>{priv?.answer}</b></p>
      {priv?.kind === 'hints' && <ol className="now-hints">{priv.hints?.map((h, i) => <li key={i} className={i < shown ? 'on' : ''}>{h}</li>)}</ol>}
    </div>
    {total > 0 && m.phase !== 'scored' && <div className="row">
      <button className="big go" disabled={shown >= total} onClick={() => run(() => revealHint(sid))}>{shown >= total ? 'All clues are on the TV' : `💡 Reveal clue ${shown + 1} of ${total}`}</button>
    </div>}
    {turn && <div className="answer-panel">
      <p className="who">{m.teams[turn].name}{c.passedTo ? ' — second chance' : ' — their pick'}</p>
      <div className="pts-row"><span>Points if correct:</span>
        <button className={pts === full ? 'on' : ''} onClick={() => setPts(full)}>Full · {full}</button>
        <button className={pts === half ? 'on' : ''} onClick={() => setPts(half)}>Half · {half}</button>
        <label className="inline">or type <input type="number" min={0} step={10} value={pts} onChange={e => setPts(Math.max(0, +e.target.value))} /></label></div>
      <div className="verdict">
        <button className="big go" onClick={() => judge(turn, 'correct')}>✓ Correct — give {pts} points</button>
        <button className="big bad" onClick={() => judge(turn, 'incorrect')}>✗ Wrong — {c.passedTo ? 'nobody gets it, show answer' : `pass to ${m.teams[other(turn)].name}`}</button>
      </div>
    </div>}
    {m.phase === 'scored' && <div className="row">
      {!m.revealedAnswer && <button onClick={() => run(() => revealAnswer(sid))}>📺 Show the answer on the TV</button>}
      <button className="big go" onClick={() => run(() => backToBoard(sid))}>⏎ Back to the board</button>
    </div>}
    {m.phase !== 'scored' && <button className="link" onClick={() => confirm('Close this tile with no points for anyone?') && run(() => finishQuestion(sid))}>Skip this tile (no points)</button>}
  </>);
}
