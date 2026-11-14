import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { useBuzzerTest } from '../audio/buzzerTestApi';
import { HostBuzzerTestPanel } from '../components/BuzzerTest';
import { ConnBadge, Gate, ScoreBar } from '../components/common';
import { JeopardyBoard } from '../components/games';
import { HOST_PERSONAS, publishBoard, useLiveSession, type UiSession } from '../components/liveSession';
import { getFirebaseClients } from '../firebase/client';
import {
  DEFAULT_COMEBACK, canUseComeback, createSession, declareComeback, deleteQuestion, finishMatch, finishQuestion, importQuestions, mutateSession, newId,
  openBuzzers, requireHost, resetBuzzer, revealAnswer, saveQuestion, score, setScreen, showQuestion, signInHost, signOutUser, startRound, subscribeQuestions,
  type PrivateQuestion, type ScoreAction,
} from '../game';
import { GAME_REGISTRY } from '../shared/gameRegistry';
import type { GameRound, ScreenId, TeamId } from '../shared/types';

const SCREENS: ScreenId[] = ['welcome', 'lobby', 'team-reveal', 'round-intro', 'game', 'winner'];
const TEAMS: TeamId[] = ['A', 'B'];

function useHostAuth() {
  const [status, setStatus] = useState<'loading' | 'out' | 'host'>('loading');
  useEffect(() => {
    try {
      return onAuthStateChanged(getFirebaseClients().auth, u => {
        if (!u || u.isAnonymous) return setStatus('out');
        requireHost().then(() => setStatus('host'), () => setStatus('out'));
      });
    } catch { setStatus('out'); }
  }, []);
  return status;
}

/** Runs an async host action, tracking busy/error. Action ids stay stable across retries until success. */
function useRun() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ids = useRef(new Map<string, string>());
  const run = async (fn: () => Promise<unknown>, idKey?: string) => {
    setBusy(true); setErr(null);
    try { await fn(); if (idKey) ids.current.delete(idKey); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const idFor = (k: string) => { let v = ids.current.get(k); if (!v) ids.current.set(k, v = newId()); return v; };
  return { busy, err, run, idFor };
}

function Login() {
  const [email, setEmail] = useState(''), [pw, setPw] = useState('');
  const { busy, err, run } = useRun();
  return (
    <form className="host-login" onSubmit={e => { e.preventDefault(); run(() => signInHost(email, pw)); }}>
      <div className="eyebrow">HOST SIGN-IN</div><h2>Sejal's Control Room</h2>
      <input className="name-input" type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" />
      <input className="name-input" type="password" placeholder="Password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" />
      <button className="go" disabled={busy || !email || !pw}>{busy ? 'Signing in…' : 'Sign in'}</button>
      {err && <p className="err">{err}</p>}
    </form>
  );
}

export default function Host() {
  const { sessionId = '' } = useParams();
  const auth = useHostAuth();
  if (auth === 'loading') return <main className="host"><div className="gate"><h2>Checking sign-in…</h2></div></main>;
  if (auth === 'out') return <main className="host"><Login /></main>;
  return <HostConsole sessionId={sessionId} />;
}

function HostConsole({ sessionId }: { sessionId: string }) {
  const { state: s, error, conn } = useLiveSession(sessionId);
  const [tab, setTab] = useState<'live' | 'teams' | 'editor'>('live');
  const test = useBuzzerTest(sessionId);
  const [bank, setBank] = useState<Record<string, PrivateQuestion>>({});
  const [bankErr, setBankErr] = useState<string | null>(null);
  useEffect(() => {
    try { return subscribeQuestions(sessionId, setBank, e => setBankErr(e.message)); } catch (e) { setBankErr((e as Error).message); }
  }, [sessionId]);
  const header = (
    <header className="host-top">
      <div><div className="eyebrow">HOST CONSOLE · {sessionId}</div><h2>Sejal's Control Room</h2><ConnBadge conn={conn} /> <button className="link" onClick={() => signOutUser()}>Sign out</button></div>
      {s && <ScoreBar s={s} highlight={s.buzz.winner?.teamId} />}
    </header>
  );
  if (!s) return <main className="host">{header}{s === null ? <CreateSession sessionId={sessionId} /> : <Gate state={s} error={error} />}</main>;
  return (
    <main className="host">
      {header}
      {error && <p className="warn">Connection problem: {error}</p>}
      {bankErr && <p className="warn">Question bank unavailable: {bankErr}</p>}
      <nav className="tabs">{(['live', 'teams', 'editor'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'live' ? 'Live' : t === 'teams' ? 'Teams & Score' : 'Question Editor'}</button>)}</nav>
      {tab === 'live' && <Live sid={sessionId} s={s} bank={bank} offline={conn !== 'live'} test={test} />}
      {tab === 'teams' && <Teams sid={sessionId} s={s} testActive={test.active} />}
      {tab === 'editor' && <Editor sid={sessionId} s={s} bank={bank} />}
    </main>
  );
}

function CreateSession({ sessionId }: { sessionId: string }) {
  const [types, setTypes] = useState<string[]>(['trivia', 'jeopardy', 'flags']);
  const [names, setNames] = useState({ A: 'Team A', B: 'Team B' });
  const [pol, setPol] = useState(DEFAULT_COMEBACK);
  const { busy, err, run } = useRun();
  const create = () => run(() => {
    const seen: Record<string, number> = {};
    const rounds: GameRound[] = types.map((t, i) => {
      seen[t] = (seen[t] ?? 0) + 1;
      return { id: newId(), gameType: t, title: GAME_REGISTRY[t].label + (types.filter(x => x === t).length > 1 ? ` ${seen[t]}` : ''), order: i, config: {} };
    });
    return createSession(sessionId, rounds, names, pol);
  });
  return (
    <section className="panel"><h3>Create session "{sessionId}"</h3>
      <p>Playlist (repeat a game type to play it twice):</p>
      <div className="row">{types.map((t, i) => <button key={i} onClick={() => setTypes(types.filter((_, j) => j !== i))}>{i + 1}. {GAME_REGISTRY[t].label} ✕</button>)}</div>
      <div className="row">{Object.values(GAME_REGISTRY).map(g => <button key={g.type} onClick={() => setTypes([...types, g.type])}>＋ {g.label}</button>)}</div>
      <div className="row">{TEAMS.map(t => <label key={t}>Team {t} name<input value={names[t]} onChange={e => setNames({ ...names, [t]: e.target.value })} /></label>)}</div>
      <div className="row">
        <label className="check"><input type="checkbox" checked={pol.enabled} onChange={e => setPol({ ...pol, enabled: e.target.checked })} />Comeback card</label>
        <label>Min deficit<input type="number" value={pol.minimumDeficit} onChange={e => setPol({ ...pol, minimumDeficit: +e.target.value })} /></label>
        <label>Fraction behind (0–1)<input type="number" step={0.05} value={pol.deficitFraction} onChange={e => setPol({ ...pol, deficitFraction: +e.target.value })} /></label>
        <label>Max extra bonus<input type="number" value={pol.maxExtra} onChange={e => setPol({ ...pol, maxExtra: +e.target.value })} /></label>
      </div>
      <button className="go" disabled={busy || !types.length} onClick={create}>{busy ? 'Creating…' : 'Create session'}</button>
      {err && <p className="err">{err}</p>}
    </section>
  );
}

function Live({ sid, s, bank, offline, test }: { sid: string; s: UiSession; bank: Record<string, PrivateQuestion>; offline: boolean; test: ReturnType<typeof useBuzzerTest> }) {
  const { busy, err, run, idFor } = useRun();
  const [manualAward, setManualAward] = useState(false), [penalize, setPenalize] = useState(true), [dd, setDd] = useState(false);
  const m = s.match, c = s.record.control, order = m.roundOrder, cur = m.currentRoundId, idx = cur ? order.indexOf(cur) : -1;
  const round = cur ? m.rounds[cur] : null, q = m.publicQuestion, winner = s.buzz.winner, instance = m.currentQuestionInstanceId ?? '';
  const questions = Object.values(bank).filter(x => x.roundId === cur);
  const canPick = m.phase === 'idle' || m.phase === 'scored';
  const go = (i: number) => order[i] && run(async () => {
    await startRound(sid, order[i]);
    const r = m.rounds[order[i]];
    if (r.gameType === 'jeopardy') await publishBoard(sid, r.id, Object.values(bank).filter(x => x.roundId === r.id).map(x => ({ id: x.id, category: x.category ?? 'Misc', points: x.basePoints })));
  });
  const mark = (teamId: TeamId, reason: 'correct' | 'incorrect') => {
    const k = `${reason}:${teamId}:${instance}`;
    run(() => score(sid, { id: idFor(k), teamId, reason, manualAward, penalizeIncorrect: penalize }), k);
  };
  const undoable = Object.values(m.scoreEvents).filter(e => e.reason !== 'undo' && !c.undone?.[e.id]).sort((a, b) => b.createdAt - a.createdAt)[0];
  const undo = () => { if (!undoable) return; const k = `undo:${undoable.id}`; run(() => score(sid, { id: idFor(k), teamId: undoable.teamId, reason: 'undo', reversesEventId: undoable.id } as ScoreAction), k); };
  return (<>
    <HostBuzzerTestPanel sid={sid} s={s} snap={test.snap} error={test.error} offline={offline} />
    <fieldset disabled={busy || offline || test.active} className="plain">
      {offline && <p className="warn">Offline – controls paused until reconnected.</p>}
      {err && <p className="err">⚠ {err}</p>}
      <section className="panel"><h3>Flow</h3>
        <div className="row">{SCREENS.map(sc => <button key={sc} className={m.screenId === sc ? 'on' : ''} onClick={() => run(() => setScreen(sid, sc))}>{sc}</button>)}
          <button className="warn-btn" onClick={() => confirm('End the match and show the winner?') && run(() => finishMatch(sid))}>Finish match</button></div>
        <div className="row">
          <button disabled={idx <= 0} onClick={() => go(idx - 1)}>◀ Back</button>
          <select value={cur ?? ''} onChange={e => { const i = order.indexOf(e.target.value); if (i >= 0) go(i); }}>
            <option value="">Choose game…</option>{order.map(id => <option key={id} value={id}>{m.rounds[id].title}</option>)}
          </select>
          <button disabled={idx >= order.length - 1} onClick={() => go(idx + 1)}>Next ▶</button>
        </div>
      </section>

      <section className="panel"><h3>Question &amp; buzzer {q && <small>· {q.basePoints} pts · phase {m.phase}</small>}</h3>
        {q ? <>
          <p className="prompt-sm">{q.prompt}</p>
          <p>Host-only answer: <b>{bank[q.id]?.answer ?? '—'}</b></p>
          <div className="row">
            <button className="go" disabled={m.phase !== 'question'} onClick={() => run(() => openBuzzers(sid))}>Open buzzers</button>
            <button className="warn-btn" onClick={() => run(() => resetBuzzer(sid, false))}>Next team's attempt</button>
            <button onClick={() => run(() => resetBuzzer(sid, true))}>Reset (everyone)</button>
            <button onClick={() => run(() => revealAnswer(sid))}>Reveal answer</button>
            <button onClick={() => run(() => finishQuestion(sid))}>Close question</button>
          </div>
          <p className="status">{winner ? <>🔔 <b>{m.teams[winner.teamId].name}</b> – {m.players[winner.playerUid]?.displayName ?? 'player'} buzzed first</> : s.buzz.open ? 'Buzzers OPEN – waiting…' : 'Buzzers closed'}</p>
          <div className="row">{TEAMS.map(t => <span key={t} className="pair">
            <button className="go" onClick={() => mark(t, 'correct')}>✓ {m.teams[t].name}</button>
            <button className="bad" onClick={() => mark(t, 'incorrect')}>✗ {m.teams[t].name}</button></span>)}
            <button disabled={!undoable} onClick={undo}>↶ Undo last</button></div>
          <div className="row">
            <label className="check"><input type="checkbox" checked={manualAward} onChange={e => setManualAward(e.target.checked)} />Manual award (device failure; no buzz winner needed)</label>
            <label className="check"><input type="checkbox" checked={penalize} onChange={e => setPenalize(e.target.checked)} />Penalize incorrect</label>
          </div>
        </> : <p>No question open. Pick one below.</p>}
      </section>

      <section className="panel"><h3>Comeback card</h3>
        <div className="row">{TEAMS.map(t => {
          const ok = canPick && !c.comebackTeam && canUseComeback(s.record, t);
          return <button key={t} className={c.comebackTeam === t ? 'on' : ''} disabled={!ok} onClick={() => run(() => declareComeback(sid, t))}>
            {c.comebackTeam === t ? `Armed: ${m.teams[t].name}` : m.comebackUsed[t] ? `${m.teams[t].name} (used)` : `Declare for ${m.teams[t].name}${ok ? '' : ' (not eligible)'}`}</button>;
        })}</div>
        <small>Declare BEFORE picking the question. Policy is fixed at session creation.</small>
      </section>

      {round && <section className="panel"><h3>{round.title} – pick question</h3>
        {GAME_REGISTRY[round.gameType].canBuzz && <label className="check"><input type="checkbox" checked={dd} onChange={e => setDd(e.target.checked)} />Daily Double (not with comeback)</label>}
        {round.gameType === 'jeopardy' ? <>
          <JeopardyBoard s={s} onPick={tid => canPick && run(() => showQuestion(sid, tid, dd))} />
          <div className="row"><button onClick={() => run(() => publishBoard(sid, round.id, questions.map(x => ({ id: x.id, category: x.category ?? 'Misc', points: x.basePoints }))))}>Republish board from bank</button></div>
        </> : <div className="qlist">{questions.map(x => <button key={x.id} disabled={!canPick || !!m.completedQuestionIds[x.id]} className={q?.id === x.id ? 'on' : ''} onClick={() => run(() => showQuestion(sid, x.id, dd))}>{x.prompt}</button>)}</div>}
        {!questions.length && <small>No questions for this round yet – add some in the Question Editor.</small>}
      </section>}
    </fieldset></>
  );
}

function Teams({ sid, s, testActive }: { sid: string; s: UiSession; testActive: boolean }) {
  const { busy, err, run, idFor } = useRun();
  const [delta, setDelta] = useState(100);
  const players = Object.values(s.match.players);
  return (
    <fieldset disabled={busy || testActive} className="plain">
      {testActive && <p className="warn">Buzzer test is active – rosters and scoring are paused. Finish the test on the Live tab.</p>}
      {err && <p className="err">⚠ {err}</p>}
      <section className="panel"><h3>Rosters &amp; host personas</h3>
        <div className="two">{TEAMS.map(t => <div key={t}>
          <input className="name-input sm" defaultValue={s.match.teams[t].name} onBlur={e => e.target.value.trim() && e.target.value !== s.match.teams[t].name && run(() => mutateSession(sid, r => { r.state.teams[t].name = e.target.value.trim(); }))} />
          <ul>{players.filter(p => p.teamId === t).map(p => <li key={p.uid}>{p.displayName} <button onClick={() => run(() => mutateSession(sid, r => { r.state.players[p.uid].teamId = t === 'A' ? 'B' : 'A'; }))}>move →</button></li>)}</ul>
          <div className="row">{HOST_PERSONAS.map(h => { const on = s.match.teams[t].hostPersonaIds.includes(h.id); return <label key={h.id} className="check"><input type="checkbox" checked={on} onChange={() => run(() => mutateSession(sid, r => { const l = r.state.teams[t].hostPersonaIds; r.state.teams[t].hostPersonaIds = on ? l.filter(x => x !== h.id) : [...l, h.id]; }))} />{h.displayName}</label>; })}</div>
        </div>)}</div>
        <small>Team artwork on the TV shows only when Team A = Vikalp + Nikhil and Team B = Dakshita + Harshal; otherwise assigned portraits are shown instead.</small>
        {!players.length && <small>No players yet – have phones open /join/{sid}.</small>}
      </section>
      <section className="panel"><h3>Manual score adjustment</h3>
        <div className="row"><input type="number" step={50} value={delta} onChange={e => setDelta(+e.target.value)} />
          {TEAMS.map(t => <span key={t} className="pair">
            <button onClick={() => { const k = `manual:${t}:${delta}`; run(() => score(sid, { id: idFor(k), teamId: t, reason: 'manual', delta }), k); }}>+ {s.match.teams[t].name}</button>
            <button onClick={() => { const k = `manual:${t}:${-delta}`; run(() => score(sid, { id: idFor(k), teamId: t, reason: 'manual', delta: -delta }), k); }}>− {s.match.teams[t].name}</button></span>)}</div>
        <small>Each click is a ledger event; undo it from the Live tab.</small>
      </section>
    </fieldset>
  );
}

function Editor({ sid, s, bank }: { sid: string; s: UiSession; bank: Record<string, PrivateQuestion> }) {
  const { busy, err, run } = useRun();
  const [roundId, setRoundId] = useState(s.match.roundOrder[0]);
  const [editing, setEditing] = useState<PrivateQuestion | null>(null);
  const [src, setSrc] = useState(''), [fmt, setFmt] = useState<'json' | 'csv'>('csv'), [note, setNote] = useState('');
  const list = Object.values(bank).filter(x => x.roundId === roundId);
  const blank = (): PrivateQuestion => ({ id: `q-${newId().slice(0, 8)}`, roundId, prompt: '', answer: '', basePoints: GAME_REGISTRY[s.match.rounds[roundId].gameType].defaultBasePoints });
  return (
    <section className="panel"><h3>Private question editor</h3>
      <p className="warn">Stored under a host-only database path. Avoid editing the question currently on screen.</p>
      {err && <p className="err">⚠ {err}</p>}
      <select value={roundId} onChange={e => { setRoundId(e.target.value); setEditing(null); }}>{s.match.roundOrder.map(id => <option key={id} value={id}>{s.match.rounds[id].title}</option>)}</select>
      <div className="qlist">{list.map(x => <button key={x.id} onClick={() => setEditing(x)}>{x.category ? x.category + ' · ' : ''}{x.basePoints} · {x.prompt}</button>)}<button className="go" onClick={() => setEditing(blank())}>＋ New question</button></div>
      {editing && <div className="editor">
        <label>ID (unique across match)<input value={editing.id} onChange={e => setEditing({ ...editing, id: e.target.value })} /></label>
        <label>Prompt<textarea value={editing.prompt} onChange={e => setEditing({ ...editing, prompt: e.target.value })} /></label>
        <label>Answer (host only)<input value={editing.answer} onChange={e => setEditing({ ...editing, answer: e.target.value })} /></label>
        <label>Points<input type="number" value={editing.basePoints} onChange={e => setEditing({ ...editing, basePoints: +e.target.value })} /></label>
        <label>Category (Jeopardy column)<input value={editing.category ?? ''} onChange={e => setEditing({ ...editing, category: e.target.value || undefined })} /></label>
        <label>Image URL (https)<input value={editing.imageUrl ?? ''} onChange={e => setEditing({ ...editing, imageUrl: e.target.value || undefined })} /></label>
        <label>Subject host<select value={editing.subjectHostId ?? ''} onChange={e => setEditing({ ...editing, subjectHostId: e.target.value || undefined })}><option value="">—</option>{HOST_PERSONAS.map(h => <option key={h.id} value={h.id}>{h.displayName}</option>)}</select></label>
        <div className="row"><button className="go" disabled={busy} onClick={() => run(async () => { await saveQuestion(sid, editing); setEditing(null); })}>Save</button>
          {bank[editing.id] && <button className="bad" disabled={busy} onClick={() => confirm('Delete this question?') && run(async () => { await deleteQuestion(sid, editing.id); setEditing(null); })}>Delete</button>}</div>
      </div>}
      <h3>Bulk import</h3>
      <p>CSV header: <code>id,roundId,prompt,answer,basePoints[,category,imageUrl,subjectHostId]</code>. Current round id: <code>{roundId}</code></p>
      <div className="row"><select value={fmt} onChange={e => setFmt(e.target.value as 'json' | 'csv')}><option value="csv">CSV</option><option value="json">JSON</option></select>
        <button disabled={busy || !src.trim()} onClick={() => run(async () => { setNote(`Imported ${await importQuestions(sid, src, fmt)} questions`); setSrc(''); })}>Import</button></div>
      <textarea className="name-input" value={src} onChange={e => setSrc(e.target.value)} placeholder="Paste CSV/JSON here" />
      {note && <p className="status">{note}</p>}
    </section>
  );
}
