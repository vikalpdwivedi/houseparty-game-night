import { useEffect, useState } from 'react';
import { clock, useCountdown } from '../components/useCountdown';
import type { UiSession } from '../components/liveSession';
import { DEFAULT_RAPID, rapidFinishTurn, rapidItems, rapidMark, rapidPause, rapidResume, rapidSetup, rapidStart, rapidUndo } from '../game';
import type { TeamId } from '../shared/types';
import type { useRun } from './hostShared';

/** Host controls for Rapid Fire: set the window once, then per team: Start → tap ✓/✗ while reading → finish and award. */
export function RapidLive({ sid, s, bank, run }: { sid: string; s: UiSession; bank: Record<string, unknown> } & Pick<ReturnType<typeof useRun>, 'run'>) {
  const id = s.match.currentRoundId ?? '', r = s.record.control.rapid?.[id], m = s.match, items = rapidItems(bank, id);
  const cursor = r?.cursor ?? 0, now = items[cursor], promptAt = (i: number) => items[i]?.q;
  const fresh = !r || (!r.teams.A.done && !r.teams.B.done && r.status === 'ready');
  const [seconds, setSeconds] = useState(r?.seconds ?? DEFAULT_RAPID.seconds), [per, setPer] = useState(r?.perCorrect ?? DEFAULT_RAPID.perCorrect), [first, setFirst] = useState<TeamId>(r?.first ?? 'A');
  const left = useCountdown(r), cur = r?.current ?? null, tally = cur && r ? r.teams[cur] : null;
  const auto = tally ? tally.correct * (r?.perCorrect ?? per) : 0;
  const [pts, setPts] = useState(auto), [edited, setEdited] = useState(false);
  useEffect(() => { if (!edited) setPts(auto); }, [auto, edited]);
  useEffect(() => { setEdited(false); }, [cur]);

  if (r?.status === 'finished') return <div className="rapid-host"><p className="guide-done">🎉 Both teams have played. Pick the next game above, or finish the match under “More controls”.</p>
    {(['A', 'B'] as TeamId[]).map(t => <p key={t}><b>{m.teams[t].name}</b>: {r.teams[t].correct} correct, {r.teams[t].wrong} wrong → +{r.teams[t].points}</p>)}</div>;

  const setup = fresh && (
    <div className="set">
      <label>Time per team (seconds)<input type="number" min={10} max={600} step={10} value={seconds} onChange={e => setSeconds(+e.target.value)} /></label>
      <label>Points per correct answer<input type="number" min={0} step={10} value={per} onChange={e => setPer(+e.target.value)} /></label>
      <div className="picker-row"><span>Goes first</span>{(['A', 'B'] as TeamId[]).map(t => <button key={t} className={first === t ? 'on' : ''} onClick={() => setFirst(t)}>{m.teams[t].name}</button>)}</div>
    </div>);

  if (!r || r.status === 'ready') return (<div className="rapid-host">
    {setup}
    <h4 className="step-title">{m.teams[(fresh ? first : cur!)].name} {fresh ? 'goes first' : 'is up next'}</h4>
    <button className="big go" onClick={() => run(async () => { if (fresh) await rapidSetup(sid, { seconds, perCorrect: per, first }); await rapidStart(sid, { total: items.length, prompt: promptAt(cursor) }); })}>▶ Start the {fresh ? seconds : r?.seconds}-second clock</button>
  </div>);

  const over = r.status === 'running' && left <= 0;
  return (<div className="rapid-host">
    <p className="who">{m.teams[cur!].name} is playing · {r.perCorrect} pts per correct answer</p>
    <div className="count" style={over ? { color: '#ff6b6b' } : undefined}>{over ? 'TIME!' : clock(left)}{r.status === 'paused' ? ' (paused)' : ''}</div>
    {items.length > 0 && <div className="now-q rapid-now">
      <p className="now-meta">Question {Math.min(cursor + 1, items.length)} of {items.length}</p>
      {now ? <><p className="now-prompt">{now.q}</p><p className="now-answer">Answer <small>(only you can see this)</small>: <b>{now.a}</b></p></> : <p className="now-prompt">That was the last question 🎉</p>}
    </div>}
    <div className="tap">
      <button className="go" disabled={items.length > 0 && !now} onClick={() => run(() => rapidMark(sid, 'correct', cursor, promptAt(cursor + 1)))}>✓ Correct · {tally!.correct}</button>
      <button className="bad" disabled={items.length > 0 && !now} onClick={() => run(() => rapidMark(sid, 'wrong', cursor, promptAt(cursor + 1)))}>✗ Wrong · {tally!.wrong}</button>
    </div>
    <div className="row">
      {items.length > 0 && <button disabled={!now} onClick={() => run(() => rapidMark(sid, 'skip', cursor, promptAt(cursor + 1)))}>⏭ Skip this question</button>}
      <button disabled={!tally!.log?.length} onClick={() => { const last = Number(tally!.log![tally!.log!.length - 1].split(':')[0]); run(() => rapidUndo(sid, promptAt(last))); }}>↶ Undo last mark</button>
      {r.status === 'running' ? <button onClick={() => run(() => rapidPause(sid))}>⏸ Pause</button> : <button className="on" onClick={() => run(() => rapidResume(sid))}>▶ Resume</button>}
    </div>
    <div className="answer-panel"><div className="pts-row"><span>Points to give {m.teams[cur!].name}:</span>
      <label className="inline"><input type="number" min={0} step={10} value={pts} onChange={e => { setPts(Math.max(0, +e.target.value)); setEdited(true); }} /></label>
      <small>{tally!.correct} × {r.perCorrect} = {auto}</small></div>
      <button className="big go" onClick={() => run(() => rapidFinishTurn(sid, pts))}>{over ? '✔ Finish turn' : '⏹ End turn early'} — give {pts} points</button></div>
  </div>);
}
