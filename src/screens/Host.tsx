import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { useBuzzerTest } from '../audio/buzzerTestApi';
import { ConnBadge, Gate, ScoreBar } from '../components/common';
import { HOST_PERSONAS, useLiveSession, type UiSession } from '../components/liveSession';
import { HostEditor } from './HostEditor';
import { HostLive } from './HostLive';
import { useRun } from './hostShared';
import { getFirebaseClients } from '../firebase/client';
import { DEFAULT_COMEBACK, DEFAULT_TEAM_NAMES, createSession, mutateSession, newId, requireHost, score, signInHost, signOutUser, subscribeQuestions, type PrivateQuestion } from '../game';
import { GAME_REGISTRY } from '../shared/gameRegistry';
import type { GameRound, TeamId } from '../shared/types';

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
      <nav className="tabs">{(['live', 'teams', 'editor'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'live' ? '▶ Run the game' : t === 'teams' ? 'Teams & scores' : '✎ Questions'}</button>)}</nav>
      {tab === 'live' && <HostLive sid={sessionId} s={s} bank={bank} offline={conn !== 'live'} test={test} />}
      {tab === 'teams' && <Teams sid={sessionId} s={s} testActive={test.active} />}
      {tab === 'editor' && <HostEditor sid={sessionId} s={s} bank={bank} />}
    </main>
  );
}

function CreateSession({ sessionId }: { sessionId: string }) {
  const [types, setTypes] = useState<string[]>(['trivia', 'photo', 'jeopardy']);
  const [names, setNames] = useState<Record<TeamId, string>>(DEFAULT_TEAM_NAMES);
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
      <div className="row">{Object.values(GAME_REGISTRY).filter(g => g.type !== 'flags').map(g => <button key={g.type} onClick={() => setTypes([...types, g.type])}>＋ {g.label}</button>)}</div>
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
