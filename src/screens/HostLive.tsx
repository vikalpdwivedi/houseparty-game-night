import { useEffect, useState } from 'react';
import { JeopardyLive } from './HostJeopardy';
import { HostBuzzerTestPanel } from '../components/BuzzerTest';
import { JeopardyBoard } from '../components/games';
import { HOST_PERSONAS, publishBoard, type UiSession } from '../components/liveSession';
import type { useBuzzerTest } from '../audio/buzzerTestApi';
import {
  STAGED_REVEAL, canUseComeback, declareComeback, finishMatch, finishQuestion, openBuzzers, resetBuzzer, revealAnswer, score, setScreen, showQuestion, startRound,
  type PrivateQuestion, type ScoreAction,
} from '../game';
import type { ScreenId, TeamId } from '../shared/types';
import { hostGuide } from './hostGuide';
import { useRun } from './hostShared';

const TEAMS: TeamId[] = ['A', 'B'];
const SCREEN_LABELS: Record<ScreenId, string> = { welcome: 'Welcome', lobby: 'Lobby', 'team-reveal': 'Meet the teams', 'round-intro': 'Game rules', game: 'Question screen', winner: 'Final result' };
const ICON = { start: '🎬', act: '👉', wait: '⏳', done: '✅' } as const;
const short = (t: string, n = 70) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

export function HostLive({ sid, s, bank, offline, test }: { sid: string; s: UiSession; bank: Record<string, PrivateQuestion>; offline: boolean; test: ReturnType<typeof useBuzzerTest> }) {
  const { busy, err, run, idFor } = useRun();
  const [manualAward, setManualAward] = useState(false), [dd, setDd] = useState(false), [pts, setPts] = useState(0);
  const m = s.match, c = s.record.control, order = m.roundOrder, cur = m.currentRoundId;
  const round = cur ? m.rounds[cur] : null, q = m.publicQuestion, winner = s.buzz.winner, instance = m.currentQuestionInstanceId ?? '';
  const questions = Object.values(bank).filter(x => x.roundId === cur);
  const priv = q ? bank[q.id] : undefined;
  const canPick = m.phase === 'idle' || m.phase === 'scored';
  const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');
  const passedTo = c.passedTo;
  const active: TeamId | null = !q || m.phase === 'scored' || m.phase === 'question' ? null : passedTo ?? winner?.teamId ?? null;
  const fullPts = q?.basePoints ?? 0, halfPts = Math.round(fullPts / 2);
  // A second chance in Know Your Hosts defaults to half; everywhere else full. Sejal can always change it.
  const suggested = passedTo && round?.gameType === 'trivia' ? halfPts : fullPts;
  const ptsKey = `${q?.id}:${passedTo ?? 'first'}`;
  useEffect(() => { setPts(suggested); }, [ptsKey, suggested]);
  const guide = hostGuide(s, questions.length);

  // Jeopardy: keep the public board in step with the private question list automatically.
  const wantTiles = round?.gameType === 'jeopardy' ? questions.map(x => `${x.id}|${x.category ?? 'Misc'}|${x.basePoints}|${x.col}`).sort().join() : null;
  const haveTiles = s.board.tiles.map(t => `${t.id}|${t.category}|${t.points}|${t.col}`).sort().join();
  const boardOf = (id: string) => Object.values(bank).filter(x => x.roundId === id).map(x => ({ id: x.id, category: x.category ?? 'Misc', points: x.basePoints, ...(x.col === undefined ? {} : { col: x.col }) }));
  useEffect(() => {
    if (cur && wantTiles !== null && wantTiles !== haveTiles && !offline) run(() => publishBoard(sid, cur, boardOf(cur)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, wantTiles, haveTiles]);

  const start = (id: string) => {
    if (id === cur && !q) return;
    if (q && m.phase !== 'scored' && !confirm('A question is still open. Leave it and switch games?')) return;
    run(async () => { await startRound(sid, id); if (m.rounds[id].gameType === 'jeopardy') await publishBoard(sid, id, boardOf(id)); });
  };
  const mark = (teamId: TeamId, reason: 'correct' | 'incorrect') => {
    const k = `${reason}:${teamId}:${instance}`;
    run(() => score(sid, { id: idFor(k), teamId, reason, manualAward, ...(reason === 'correct' ? { points: pts } : {}) }), k);
  };
  const undoable = Object.values(m.scoreEvents).filter(e => e.reason !== 'undo' && !c.undone?.[e.id]).sort((a, b) => b.createdAt - a.createdAt)[0];
  const undo = () => { if (!undoable) return; const k = `undo:${undoable.id}`; run(() => score(sid, { id: idFor(k), teamId: undoable.teamId, reason: 'undo', reversesEventId: undoable.id } as ScoreAction), k); };
  const done = (x: PrivateQuestion) => !!m.completedQuestionIds[x.id];
  const pick = (x: PrivateQuestion) => run(() => showQuestion(sid, x.id, dd));
  const staged = !!round && STAGED_REVEAL.has(round.gameType) && !!q && !q.prompt;

  const qBtn = (x: PrivateQuestion, label: string, thumb?: string) => (
    <button key={x.id} className={`pick ${done(x) ? 'done' : ''} ${q?.id === x.id ? 'on' : ''}`} disabled={!canPick || done(x)} onClick={() => pick(x)}>
      {thumb && <img src={thumb} alt="" />}<b>{done(x) ? '✔' : x.basePoints}</b><span>{label}</span>
    </button>
  );
  const picker = () => {
    if (!round) return null;
    if (!questions.length) return <p className="hint">No questions for this game yet. Open the <b>Questions</b> tab to add some.</p>;
    if (round.gameType === 'jeopardy') return <JeopardyBoard s={s} onPick={tid => canPick && bank[tid] && pick(bank[tid])} />;
    if (round.gameType === 'trivia') return <>{HOST_PERSONAS.map(h => {
      const list = questions.filter(x => x.subjectHostId === h.id); if (!list.length) return null;
      return <div key={h.id} className="pick-group"><h4><img src={h.imagePath} alt="" />{h.displayName}</h4><div className="qlist">{list.map(x => qBtn(x, short(x.prompt)))}</div></div>;
    })}{questions.filter(x => !x.subjectHostId).length > 0 && <div className="qlist">{questions.filter(x => !x.subjectHostId).map(x => qBtn(x, short(x.prompt)))}</div>}</>;
    return <div className="qlist">{questions.map(x => qBtn(x, round.gameType === 'flags' ? short(x.answer) : short(x.prompt), x.imageData ?? x.imageUrl))}</div>;
  };

  return (<>
    <HostBuzzerTestPanel sid={sid} s={s} snap={test.snap} error={test.error} offline={offline} />
    <fieldset disabled={busy || offline || test.active} className="plain">
      {offline && <p className="warn">Offline – controls paused until reconnected.</p>}
      {err && <p className="err">⚠ {err}</p>}

      <section className={`guide tone-${guide.tone}`} aria-live="polite">
        <span className="guide-icon" aria-hidden>{ICON[guide.tone]}</span>
        <div><h2>{guide.title}</h2><p>{guide.hint}</p></div>
      </section>

      <section className="panel"><h3>1 · Games</h3>
        <div className="game-chips">{order.map((id, i) => {
          const r = m.rounds[id], list = Object.values(bank).filter(x => x.roundId === id), n = list.filter(x => m.completedQuestionIds[x.id]).length;
          return <button key={id} className={id === cur ? 'on' : ''} onClick={() => start(id)}><b>{i + 1}. {r.title}</b><small>{id === cur ? 'Playing now' : list.length ? `${n}/${list.length} done` : 'no questions yet'}</small></button>;
        })}</div>
      </section>

      {round?.gameType === 'jeopardy' && <section className="panel"><h3>2 · {q ? 'This tile' : 'The board'}</h3>
        {!questions.length ? <p className="hint">No questions for this game yet. Open the <b>Questions</b> tab to fill the board.</p> : <JeopardyLive sid={sid} s={s} bank={bank} run={run} idFor={idFor} dd={dd} />}
      </section>}
      {round && round.gameType !== 'jeopardy' && <section className="panel"><h3>2 · {q ? 'This question' : 'Pick a question'}</h3>
        {q && m.phase === 'question' && <button className="big go" onClick={() => run(() => openBuzzers(sid))}>{staged ? '▶ Show question & open buzzers' : '▶ Open buzzers'}</button>}
        {q && m.phase === 'buzzing' && !winner && <button className="big quiet" onClick={() => run(() => finishQuestion(sid))}>Nobody buzzed — close this question</button>}

        {q && <div className="now-q">
          <p className="now-prompt">{priv?.prompt ?? q.prompt}</p>
          {priv && round.gameType !== 'photo' && <p className="now-answer">Answer <small>(only you can see this)</small>: <b>{priv.answer}</b></p>}
          {(priv?.imageData ?? priv?.imageUrl) && <img className="now-img" src={priv?.imageData ?? priv?.imageUrl} alt="" />}
          <p className="hint">Worth {q.basePoints} points</p>
        </div>}

        {active && <div className="answer-panel">
          <p className="who">{m.teams[active].name}{passedTo ? ' — second chance' : ' — buzzed first'}</p>
          <div className="pts-row"><span>Points if correct:</span>
            <button className={pts === fullPts ? 'on' : ''} onClick={() => setPts(fullPts)}>Full · {fullPts}</button>
            <button className={pts === halfPts ? 'on' : ''} onClick={() => setPts(halfPts)}>Half · {halfPts}</button>
            <label className="inline">or type <input type="number" min={0} step={10} value={pts} onChange={e => setPts(Math.max(0, +e.target.value))} /></label></div>
          <div className="verdict">
            <button className="big go" onClick={() => mark(active, 'correct')}>✓ Correct — give {pts} points</button>
            <button className="big bad" onClick={() => mark(active, 'incorrect')}>✗ Wrong — {!c.attemptedTeams?.[other(active)] && !c.comebackTeam ? `pass to ${m.teams[other(active)].name}` : 'end question'}</button>
          </div>
        </div>}

        {q && (m.phase === 'scored' || m.phase === 'buzzing' || m.phase === 'locked' || m.phase === 'revealed') && <div className="row">
          {round.gameType !== 'photo' && <button disabled={!!m.revealedAnswer} onClick={() => run(() => revealAnswer(sid))}>{m.revealedAnswer ? '✔ Answer is on the TV' : '📺 Show the answer on the TV'}</button>}
          {m.phase === 'scored' && <button disabled={!undoable} onClick={undo}>↶ Undo last score</button>}
        </div>}

        {canPick && <><h4 className="step-title">{q ? 'Next question' : 'Tap a question to put it on the TV'}</h4>{picker()}</>}
        {!canPick && <p className="hint">Finish this question to pick the next one.</p>}
      </section>}

      <details className="more panel"><summary>More controls <small>(rarely needed)</small></summary>
        <h4>Change what the TV is showing</h4>
        <div className="row">{(Object.keys(SCREEN_LABELS) as ScreenId[]).map(sc => <button key={sc} className={m.screenId === sc ? 'on' : ''} onClick={() => run(() => setScreen(sid, sc))}>{SCREEN_LABELS[sc]}</button>)}</div>
        {q && round?.gameType !== 'jeopardy' && <>
          <h4>Fix a mistake</h4>
          <div className="row">
            <button onClick={() => run(() => resetBuzzer(sid, false))}>Let the other team buzz</button>
            <button onClick={() => run(() => resetBuzzer(sid, true))}>Let everyone buzz again</button>
            <button onClick={() => run(() => finishQuestion(sid))}>Close this question without points</button>
            <button disabled={!undoable} onClick={undo}>↶ Undo last score</button>
          </div>
          <label className="check"><input type="checkbox" checked={manualAward} onChange={e => setManualAward(e.target.checked)} />A phone isn’t working — let me give points without a buzz</label>
          {manualAward && <div className="row">{TEAMS.map(t => <span key={t} className="pair">
            <button className="go" onClick={() => mark(t, 'correct')}>✓ {m.teams[t].name} (+{pts})</button>
            <button className="bad" onClick={() => mark(t, 'incorrect')}>✗ {m.teams[t].name} wrong</button></span>)}</div>}
        </>}
        {round?.gameType === 'jeopardy' && <>
          <h4>Fix a mistake</h4>
          <div className="row"><button disabled={!undoable} onClick={undo}>↶ Undo last score</button></div>
          <h4>Jeopardy extras</h4>
          <label className="check"><input type="checkbox" checked={dd} onChange={e => setDd(e.target.checked)} />Make the next question a Daily Double</label>
          <div className="row">{TEAMS.map(t => {
            const ok = canPick && !c.comebackTeam && canUseComeback(s.record, t);
            return <button key={t} className={c.comebackTeam === t ? 'on' : ''} disabled={!ok} onClick={() => run(() => declareComeback(sid, t))}>
              {c.comebackTeam === t ? `Comeback armed: ${m.teams[t].name}` : m.comebackUsed[t] ? `${m.teams[t].name}: comeback used` : `Comeback card for ${m.teams[t].name}${ok ? '' : ' (not available)'}`}</button>;
          })}</div>
          <small>Do this before picking the question.</small>
        </>}
        <h4>End of the night</h4>
        <button className="warn-btn" onClick={() => confirm('End the match and show the winner on the TV?') && run(() => finishMatch(sid))}>🏆 Finish match & show the winner</button>
      </details>
    </fieldset></>
  );
}
