import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBuzzerTest } from '../audio/buzzerTestApi';
import { PhoneTestBuzzer } from '../components/BuzzerTest';
import { ConnBadge, Gate } from '../components/common';
import { useLiveSession } from '../components/liveSession';
import { buzz, joinTeam, signInPlayer } from '../game';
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
        <h1>Pick your <em>side</em></h1>
        <input className="name-input" placeholder="Your name" value={name} maxLength={40} onChange={e => setName(e.target.value)} />
        <div className="team-pick">
          {(['A', 'B'] as TeamId[]).map(t => <button key={t} className={`team-btn team-${t}`} disabled={busy || !(name.trim() || player)} onClick={() => join(t)}>{s.match.teams[t].name}<small>{s.match.teams[t].memberIds.length} joined</small></button>)}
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
  else if (winner?.playerUid === uid) status = 'buzzed';
  else if (winner) status = 'locked';
  else if (offline) status = 'offline';
  else if (s.buzz.open && eligible && !attempted) status = 'ready';
  const label = {
    pending: 'SENDING…', buzzed: 'YOU BUZZED FIRST!', offline: 'RECONNECTING…',
    locked: winner?.teamId === team ? 'YOUR TEAM HAS IT' : 'LOCKED OUT',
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
  return (
    <main className="phone buzzer-screen">
      <div className="phone-top">
        <ConnBadge conn={conn} />
        <span className={`team-tag team-${team}`}>{s.match.teams[team].name} · {player.displayName}</span>
      </div>
      {q ? <p className="phone-q">{q.category ? q.category + ' · ' : ''}{q.basePoints} pts</p> : lobby && <button className="link" onClick={() => setMsg('switch')}>Switch team</button>}
      <div className="buzzer-wrap"><button className={`buzzer ${status}`} disabled={status !== 'ready'} onClick={press} aria-live="polite">{label}</button></div>
      {msg && <p className="err">{msg}</p>}
      <div className="phone-score">{s.match.teams.A.name} <b>{s.match.teams.A.score}</b> · <b>{s.match.teams.B.score}</b> {s.match.teams.B.name}</div>
    </main>
  );
}
