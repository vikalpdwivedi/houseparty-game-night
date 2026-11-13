import { useParams } from 'react-router-dom';
import { ConnBadge, Confetti, Gate, HostPortrait, JoinPanel, ScoreBar } from '../components/common';
import { GAME_RENDERERS } from '../components/games';
import { useLiveSession, type UiSession } from '../components/liveSession';
import { GAME_REGISTRY } from '../shared/gameRegistry';
import type { TeamId } from '../shared/types';

function Welcome({ s }: { s: UiSession }) {
  return (
    <section className="scene center">
      <div className="eyebrow">NOV 14 · HOUSE PARTY</div>
      <h1 className="rise">Welcome to <em>Game Night</em></h1>
      <p>Five faces. Two teams. One champion.</p>
      <div className="characters">{s.hosts.map((h, i) => <div key={h.id} className="char-wrap" style={{ animationDelay: `${i * 0.15}s` }}><HostPortrait host={h} size="md" /></div>)}</div>
    </section>
  );
}

function Lobby({ s, sessionId }: { s: UiSession; sessionId: string }) {
  const players = Object.values(s.match.players);
  return (
    <section className="scene">
      <h1>Lobby</h1>
      <JoinPanel sessionId={sessionId} />
      <div className="teams-grid">
        {(['A', 'B'] as TeamId[]).map(id => (
          <div key={id} className={`team-card team-${id}`}>
            <h2>{s.match.teams[id].name}</h2>
            <ul>{players.filter(p => p.teamId === id).map(p => <li key={p.uid} className="pop">{p.displayName}</li>)}</ul>
            {!players.some(p => p.teamId === id) && <small>Waiting for players…</small>}
          </div>
        ))}
      </div>
    </section>
  );
}

function TeamReveal({ s }: { s: UiSession }) {
  return (
    <section className="scene center">
      <h1>Meet the <em>teams</em></h1>
      <div className="teams-grid big">
        {(['A', 'B'] as TeamId[]).map((id, n) => (
          <div key={id} className={`team-card team-${id} reveal`} style={{ animationDelay: `${n * 0.8}s` }}>
            <h2>{s.match.teams[id].name}</h2>
            <div className="characters">{s.match.teams[id].hostPersonaIds.map(hid => <HostPortrait key={hid} size="sm" host={s.hosts.find(h => h.id === hid)} />)}</div>
            <ul>{s.match.teams[id].memberIds.map(m => <li key={m}>{s.match.players[m]?.displayName}</li>)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function RoundIntro({ s }: { s: UiSession }) {
  const r = s.match.currentRoundId ? s.match.rounds[s.match.currentRoundId] : null;
  const idx = r ? s.match.roundOrder.indexOf(r.id) + 1 : 0;
  return (
    <section className="scene center">
      <div className="eyebrow">ROUND {idx} OF {s.match.roundOrder.length}</div>
      <h1 className="rise">{r?.title ?? 'Get ready'}</h1>
      <div className="playlist">{s.match.roundOrder.map(id => <span key={id} className={id === r?.id ? 'on' : ''}>{s.match.rounds[id].title}</span>)}</div>
    </section>
  );
}

function Game({ s }: { s: UiSession }) {
  const m = s.match, r = m.currentRoundId ? m.rounds[m.currentRoundId] : null, q = m.publicQuestion;
  const mod = r ? GAME_RENDERERS[r.gameType] : undefined;
  const winner = s.buzz.winner, winTeam = winner ? m.teams[winner.teamId] : null;
  const winPlayer = winner ? m.players[winner.playerUid] : null;
  if (!q) return <section className="scene center"><div className="eyebrow">{r?.title}</div>{mod?.idle(s)}</section>;
  const canBuzz = r ? GAME_REGISTRY[r.gameType]?.canBuzz : false;
  return (
    <section className="scene question">
      <div className="q-head"><span className="chip">{q.category ?? r?.title}</span><span className="chip gold">{q.basePoints} pts</span>
        {canBuzz && <span className={`chip buzz-state ${s.buzz.open ? 'open' : 'closed'}`}>{winner ? 'LOCKED' : s.buzz.open ? 'BUZZERS OPEN' : 'BUZZERS CLOSED'}</span>}</div>
      <div className="q-body">{mod?.media(s)}<h1 className="prompt">{q.prompt}</h1></div>
      {m.revealedAnswer && <div className="answer-banner pop">{m.revealedAnswer}</div>}
      {winTeam && <div className={`winner-banner team-${winner!.teamId}`}><span>🔔 {winTeam.name}</span><small>{winPlayer?.displayName} buzzed first</small></div>}
    </section>
  );
}

function Winner({ s }: { s: UiSession }) {
  const { A, B } = s.match.teams, tie = A.score === B.score, w = A.score > B.score ? A : B;
  return (
    <section className="scene center">
      <Confetti />
      <div className="eyebrow">FINAL RESULT</div>
      <h1 className="rise">{tie ? <>It's a <em>tie!</em></> : <><em>{w.name}</em> wins!</>}</h1>
      <ScoreBar s={s} highlight={tie ? null : w.id} />
    </section>
  );
}

export default function TV() {
  const { sessionId = '' } = useParams();
  const { state: s, error, conn } = useLiveSession(sessionId);
  if (!s) return <main className="tv"><Gate state={s} error={error} /></main>;
  const screen = s.match.screenId;
  return (
    <main className="tv">
      {conn !== 'live' && <div className="tv-conn"><ConnBadge conn={conn} /></div>}
      <div key={screen} className="screen-in">
        {screen === 'welcome' && <Welcome s={s} />}
        {screen === 'lobby' && <Lobby s={s} sessionId={sessionId} />}
        {screen === 'team-reveal' && <TeamReveal s={s} />}
        {screen === 'round-intro' && <RoundIntro s={s} />}
        {screen === 'game' && <Game s={s} />}
        {screen === 'winner' && <Winner s={s} />}
      </div>
      {screen !== 'winner' && screen !== 'welcome' && <footer className="tv-foot"><ScoreBar s={s} highlight={s.buzz.winner?.teamId} /></footer>}
    </main>
  );
}
