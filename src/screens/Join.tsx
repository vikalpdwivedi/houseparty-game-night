import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBuzzerTest } from '../audio/buzzerTestApi';
import { PhoneTestBuzzer } from '../components/BuzzerTest';
import { ConnBadge, Gate } from '../components/common';
import { HostPortrait } from '../components/common';
import { useLiveSession } from '../components/liveSession';
import { buzz, joinTeam, lobbyBuzz, signInPlayer } from '../game';
import { useLobbyTests } from '../components/useLobbyTests';
import type { TeamId } from '../shared/types';

export default function Join() {
  const { sessionId = '' } = useParams();
  const { state: s, error, conn } = useLiveSession(sessionId);
  const [uid, setUid] = useState<string | null>(null);
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const test = useBuzzerTest(sessionId);
  const lobbyTests = useLobbyTests(sessionId);
  const [lobbySending, setLobbySending] = useState(false);
  const instance = s?.match.currentQuestionInstanceId ?? null;
  useEffect(() => { signInPlayer().then(u => setUid(u.uid)).catch(e => setAuthErr(e.message)); }, []);
  useEffect(() => { setMsg(null); setPending(false); }, [instance]);

  if (authErr) return <main className="phone"><div className="gate"><h2>Sign-in failed</h2><p>{authErr}</p></div></main>;
  if (!s || !uid) return <main className="phone"><Gate state={s} error={error} />{s && !uid && <div className="gate"><h2>Signing in…</h2></div>}</main>;

  const player = s.match.players[uid];
  const lobby = s.match.screenId === 'lobby';
  if (!player || (lobby && msg === 'switch')) {
    const join = async (t: TeamId) => {
      setBusy(true); setMsg(null);
      try { await joinTeam(sessionId, t, name || player?.displayName || ''); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
    };
    return (
      <main className="phone">
        <div className="eyebrow">ROOM {sessionId}</div>
        <h1>Pick your <em>host team</em></h1>
        <input className="name-input" placeholder="Your name" value={name} maxLength={40} onChange={e => setName(e.target.value)} />
        <div className="team-pick">
          {(['A', 'B'] as TeamId[]).map(t => <button key={t} className={`team-btn team-${t}`} disabled={busy || !(name.trim() || player)} onClick={() => join(t)}>{s.match.teams[t].name}<span className="host-strip">{s.match.teams[t].hostPersonaIds.map(hid => <HostPortrait key={hid} size="sm" label={false} host={s.hosts.find(h => h.id === hid)} />)}</span><small>{s.match.teams[t].memberIds.length} joined</small></button>)}
        </div>
        {msg && msg !== 'switch' && <p className="err">{msg}</p>}
        <ConnBadge conn={conn} />
      </main>
    );
  }

  if (test.active && test.snap) return <PhoneTestBuzzer sid={sessionId} s={s} uid={uid} team={player.teamId} snap={test.snap} conn={conn} />;
  const { winner } = s.buzz, q = s.match.publicQuestion, team = player.teamId;
  const attempted = !!s.record.control.attemptedTeams?.[team];
  const eligible = !!q?.eligibleTeams.includes(team);
  const offline = conn !== 'live';
  let status: 'pending' | 'buzzed' | 'locked' | 'ready' | 'wait' | 'offline' = 'wait';
  if (pending) status = 'pending';
  else if (s.record.control.passedTo === team) status = 'buzzed';
  else if (s.record.control.passedTo) status = 'locked';
  else if (winner?.playerUid === uid) status = 'buzzed';
  else if (winner) status = 'locked';
  else if (offline) status = 'offline';
  else if (s.buzz.open && eligible && !attempted) status = 'ready';
  const label = {
    pending: 'SENDING…', buzzed: s.record.control.passedTo === team ? 'YOUR TURN TO ANSWER!' : 'YOU BUZZED FIRST!', offline: 'RECONNECTING…',
    locked: s.record.control.passedTo ? 'OTHER TEAM’S SECOND CHANCE' : winner?.teamId === team ? 'YOUR TEAM HAS IT' : 'LOCKED OUT',
    ready: 'BUZZ!', wait: !q ? 'WAITING' : attempted ? 'YOUR TEAM ALREADY TRIED' : !eligible ? 'NOT YOUR TURN' : 'WAIT FOR HOST',
  }[status];
  const press = async () => {
    if (status !== 'ready' || !instance) return;
    setPending(true); setMsg(null);
    try {
      const r = await buzz(sessionId, instance, team);
      navigator.vibrate?.(r.status === 'won' ? 200 : 60);
      if (r.status === 'lost') setMsg('Too slow – another team buzzed first.');
    } catch (e) { setMsg(`Buzz not confirmed: ${(e as Error).message}. Tap to retry.`); }
    finally { setPending(false); }
  };
  const pressLobby = async () => {
    if (lobbySending || offline) return;
    setLobbySending(true); setMsg(null);
    try { await lobbyBuzz(sessionId, team); navigator.vibrate?.(150); } catch (e) { setMsg(`Test not confirmed: ${(e as Error).message}. Tap to retry.`); }
    finally { setLobbySending(false); }
  };
  const round = s.match.currentRoundId ? s.match.rounds[s.match.currentRoundId] : null;
  const jeo = round?.gameType === 'jeopardy' && !lobby ? s.record.control.jeopardy : undefined;
  const rapid = round?.gameType === 'rapid' && !lobby ? s.record.control.rapid?.[round.id] : undefined;
  const turnTeam = q && jeo ? s.record.control.passedTo ?? jeo.turn : jeo?.picker;
  const showLobbyTest = lobby && !q;
  const myTest = lobbyTests.tests[uid];
  return (
    <main className="phone buzzer-screen">
      <header className={`phone-team team-${team}`}>
        <div className="pt-faces" aria-hidden>
          {s.match.teams[team].hostPersonaIds.map(hid => { const h = s.hosts.find(x => x.id === hid); return h && <img key={hid} src={h.imagePath} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />; })}
        </div>
        <div className="pt-info"><span className="pt-label">YOUR TEAM</span><b>{s.match.teams[team].name}</b><small>{player.displayName}</small></div>
        <ConnBadge conn={conn} />
      </header>
      {q && !jeo && !rapid ? <p className="phone-q">{q.category ? q.category + ' · ' : ''}{q.basePoints} pts{s.match.rounds[q.roundId]?.gameType === 'photo' && q.prompt ? ` · find: ${q.prompt}` : ''}</p> : lobby && <button className="link" onClick={() => setMsg('switch')}>Switch team</button>}
      {rapid ? <div className="jeo-phone">
        <div className="jeo-logo" aria-hidden>⏱️</div><h2>Rapid Fire!</h2>
        <p>Look at the TV. Answer Sejal’s questions out loud — no buzzers needed.</p>
        {rapid.current ? <p className={`jeo-turn team-${rapid.current}`}>{rapid.current === team ? 'Your team is up!' : `${s.match.teams[rapid.current].name} is up`}</p> : <p className="jeo-turn team-A">Rapid Fire complete!</p>}
      </div> : jeo ? <div className="jeo-phone">
        <div className="jeo-logo" aria-hidden>🎯</div><h2>Jeopardy is on!</h2>
        <p>Look at the TV — no buzzers this round. Talk it over with your team and tell Sejal your answer out loud.</p>
        {turnTeam && <p className={`jeo-turn team-${turnTeam}`}>{turnTeam === team ? (q ? 'Your team is answering!' : 'Your team picks the next tile!') : (q ? `${s.match.teams[turnTeam].name} is answering` : `${s.match.teams[turnTeam].name} picks next`)}</p>}
      </div> : showLobbyTest ? <div className="buzzer-wrap lobby-test">
        <button className={`buzzer lobby-test-btn ${myTest ? 'done' : ''}`} disabled={lobbySending || offline} onClick={pressLobby}>{lobbySending ? 'SENDING…' : offline ? 'RECONNECTING…' : myTest ? <>✔ THE TV HEARD YOU!<small>Tap to test again</small></> : <>TEST MY BUZZER<small>Tap — the TV will play your team’s sound</small></>}</button>
      </div> :
      <div className="buzzer-wrap"><button className={`buzzer ${status}`} disabled={status !== 'ready'} onClick={press} aria-live="polite">{label}</button></div>}
      {msg && !jeo && !rapid && <p className="err">{msg}</p>}
      <div className="phone-scores">{(['A', 'B'] as TeamId[]).map(id => <div key={id} className={`ps team-${id} ${id === team ? 'me' : ''}`}><span>{s.match.teams[id].name}{id === team && <em>YOU</em>}</span><b>{s.match.teams[id].score}</b></div>)}</div>
    </main>
  );
}
