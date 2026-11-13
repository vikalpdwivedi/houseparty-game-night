import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useConnection } from '../components/common';
import { useSession } from '../components/sessionAdapter';
import type { TeamId } from '../shared/types';

type Local = 'idle' | 'pending' | 'won' | 'lost';

export default function Join() {
  const { sessionId = 'DEMO123' } = useParams();
  const { adapter, state: s } = useSession();
  const online = useConnection();
  const key = `hp-uid-${sessionId}`;
  const [uid, setUid] = useState<string | null>(() => { try { return localStorage.getItem(key); } catch { return null; } });
  const [name, setName] = useState('');
  const [local, setLocal] = useState<Local>('idle');
  const instance = s?.match.currentQuestionInstanceId;
  useEffect(() => setLocal('idle'), [instance]);
  // Recover: if a refresh lost the player record, show join again.
  const player = uid && s ? s.match.players[uid] : null;

  if (!s) return <main className="phone"><h2>Connecting…</h2></main>;
  if (!player) {
    const join = (t: TeamId) => {
      if (!name.trim()) return;
      const id = adapter.joinTeam(name.trim(), t); setUid(id);
      try { localStorage.setItem(key, id); } catch { /* ignore */ }
    };
    return (
      <main className="phone">
        <div className="eyebrow">ROOM {sessionId}</div>
        <h1>Pick your <em>side</em></h1>
        <input className="name-input" placeholder="Your name" value={name} maxLength={20} onChange={e => setName(e.target.value)} />
        <div className="team-pick">
          {(['A', 'B'] as TeamId[]).map(t => <button key={t} className={`team-btn team-${t}`} disabled={!name.trim()} onClick={() => join(t)}>{s.match.teams[t].name}<small>{s.match.teams[t].memberIds.length} joined</small></button>)}
        </div>
      </main>
    );
  }

  const winner = s.buzz.winner, open = s.buzz.open, q = s.match.publicQuestion;
  const mineWon = winner?.playerUid === uid, teamWon = winner?.teamId === player.teamId;
  let status: 'pending' | 'buzzed' | 'locked' | 'ready' | 'wait' = 'wait';
  if (local === 'pending') status = 'pending';
  else if (mineWon) status = 'buzzed';
  else if (winner) status = 'locked';
  else if (open) status = 'ready';
  const label = { pending: 'SENDING…', buzzed: 'YOU BUZZED FIRST!', locked: teamWon ? 'YOUR TEAM HAS IT' : 'LOCKED OUT', ready: 'BUZZ!', wait: q ? 'WAIT FOR HOST' : 'WAITING' }[status];
  const press = async () => {
    if (status !== 'ready') return;
    setLocal('pending');
    const r = await adapter.buzz(uid!); setLocal(r === 'won' ? 'won' : 'lost');
    navigator.vibrate?.(r === 'won' ? 200 : 60);
  };
  return (
    <main className="phone buzzer-screen">
      <div className="phone-top">
        <span className={`conn ${online ? 'on' : 'off'}`}>{online ? '● Connected' : '○ Offline – reconnecting'}</span>
        <span className={`team-tag team-${player.teamId}`}>{s.match.teams[player.teamId].name} · {player.displayName}</span>
      </div>
      {q && <p className="phone-q">{q.category ? q.category + ' · ' : ''}{q.basePoints} pts</p>}
      <button className={`buzzer ${status}`} disabled={status !== 'ready'} onClick={press} aria-live="polite">{label}</button>
      <div className="phone-score">{s.match.teams.A.name} <b>{s.match.teams.A.score}</b> · <b>{s.match.teams.B.score}</b> {s.match.teams.B.name}</div>
    </main>
  );
}
