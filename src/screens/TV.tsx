import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { tvAudio } from '../audio/engine';
import { useLobbyTests } from '../components/useLobbyTests';
import { useTvAudioEvents } from '../audio/useTvAudio';
import { useBuzzerTest } from '../audio/buzzerTestApi';
import { TvTestOverlay } from '../components/BuzzerTest';
import { AudioControls } from '../components/AudioControls';
import { ConnBadge, Confetti, Gate, HostPortrait, JoinPanel, PlayerChip, ScoreBar } from '../components/common';
import { Art } from '../components/Art';
import { COMEBACK_BANNER, DAILY_DOUBLE_BANNER, TEAM_ART, TIE_ART, WELCOME_ART, asset, bannerForRound, bothTeamArtsMatch, matchOutcome, questionArt, specialBanner, teamArtMatches } from '../components/visualState';
import { GAME_RENDERERS, HOW_TO_PLAY } from '../components/games';
import { useLiveSession, type UiSession } from '../components/liveSession';
import { GAME_REGISTRY } from '../shared/gameRegistry';
import type { TeamId } from '../shared/types';

function Welcome() {
  return (
    <section className="scene welcome-scene">
      <Art className="welcome-bg" src={WELCOME_ART} eager />
      <div className="welcome-copy">
        <div className="eyebrow">NOV 14 · HOUSE PARTY</div>
        <h1 className="rise">Welcome to <em>Game Night</em></h1>
        <p>Five faces. Two teams. One champion.</p>
      </div>
      <div className="welcome-icons" aria-hidden>
        {['buzzer', 'trophy', 'lightbulb'].map((n, i) => <span key={n} style={{ animationDelay: `${i * 0.5}s` }}><Art className="float-icon" src={asset(`ui/icons/${n}.webp`)} eager /></span>)}
      </div>
    </section>
  );
}

/** Plays the pressing guest's team sound and flashes their chip, so everyone sees (and hears) that their buzzer reaches the TV. */
function useLobbyBuzzFeedback(sessionId: string) {
  const { tests, loaded } = useLobbyTests(sessionId);
  const seen = useRef<Record<string, number> | null>(null);
  const [flash, setFlash] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!loaded) return;
    const prev = seen.current;
    seen.current = Object.fromEntries(Object.entries(tests).map(([u, t]) => [u, Number(t.committedAt) || 0]));
    if (!prev) return; // first snapshot is history, not a live press
    const fresh = Object.entries(tests).filter(([u, t]) => (Number(t.committedAt) || 0) > (prev[u] ?? 0));
    if (!fresh.length) return;
    tvAudio().play(fresh[fresh.length - 1][1].teamId === 'A' ? 'teamA' : 'teamB');
    setFlash(f => ({ ...f, ...Object.fromEntries(fresh.map(([u]) => [u, true])) }));
    const h = setTimeout(() => setFlash(f => { const n = { ...f }; for (const [u] of fresh) delete n[u]; return n; }), 1600);
    return () => clearTimeout(h);
  }, [tests, loaded]);
  return { tests, flash };
}

function Lobby({ s, sessionId }: { s: UiSession; sessionId: string }) {
  const players = Object.values(s.match.players);
  const { tests, flash } = useLobbyBuzzFeedback(sessionId);
  const assigned = (['A', 'B'] as TeamId[]).some(id => s.match.teams[id].hostPersonaIds.length);
  return (
    <section className="scene lobby">
      <div className="lobby-head"><div className="eyebrow">HOUSE PARTY GAME NIGHT</div><h1>Lobby <small className="count">{players.length} joined</small></h1></div>
      <div className="lobby-main">
        <JoinPanel sessionId={sessionId} />
        <div className="lobby-right">
          {!assigned && <div className="host-strip"><span className="strip-label">Tonight's hosts</span>{s.hosts.map(h => <HostPortrait key={h.id} host={h} size="sm" featured />)}</div>}
          <div className="teams-grid">
            {(['A', 'B'] as TeamId[]).map(id => {
              const mine = players.filter(p => p.teamId === id), t = s.match.teams[id];
              return (
                <div key={id} className={`team-card team-${id}`}>
                  <h2>{t.name}<span className="count">{mine.length}</span></h2>
                  {assigned && <div className="host-strip">{t.hostPersonaIds.map(hid => <HostPortrait key={hid} size="sm" featured host={s.hosts.find(h => h.id === hid)} />)}</div>}
                  <ul className="chips">{mine.map(p => <PlayerChip key={p.uid} name={p.displayName} teamId={id} tested={!!tests[p.uid]} flash={!!flash[p.uid]} />)}</ul>
                  {!mine.length && <small>Waiting for players…</small>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function TeamReveal({ s }: { s: UiSession }) {
  return (
    <section className="scene center">
      <h1>Meet the <em>teams</em></h1>
      <div className="teams-grid big">
        {(['A', 'B'] as TeamId[]).map((id, n) => (
          <div key={id} className={`team-card team-${id} reveal`} style={{ animationDelay: `${n * 0.8}s` }}>
            {teamArtMatches(s.match.teams[id]) && <Art className="team-art" src={TEAM_ART(id).reveal} alt={`${s.match.teams[id].name} artwork`} />}
            <h2>{s.match.teams[id].name}</h2>
            <div className="host-strip">{s.match.teams[id].hostPersonaIds.map(hid => <HostPortrait key={hid} size="sm" featured host={s.hosts.find(h => h.id === hid)} />)}</div>
            <ul className="chips">{s.match.teams[id].memberIds.map(m => s.match.players[m] && <PlayerChip key={m} name={s.match.players[m].displayName} teamId={id} />)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function RoundIntro({ s }: { s: UiSession }) {
  const r = s.match.currentRoundId ? s.match.rounds[s.match.currentRoundId] : null;
  const idx = r ? s.match.roundOrder.indexOf(r.id) + 1 : 0;
  const banner = bannerForRound(r);
  return (
    <section className={`scene center round-intro ${r && HOW_TO_PLAY[r.gameType] ? 'has-rules' : ''}`}>
      <Art className="host-pose bob" src={asset('characters/poses/sejal_host_presenting.webp')} />
      <div className="eyebrow">ROUND {idx} OF {s.match.roundOrder.length}</div>
      <h1 className="rise">{r?.title ?? 'Get ready'}</h1>
      {banner && <Art className="game-banner" src={banner} />}
      {r && HOW_TO_PLAY[r.gameType] && <div className="how-to"><p className="tagline">{HOW_TO_PLAY[r.gameType].tagline}</p><ol>{HOW_TO_PLAY[r.gameType].steps.map(t => <li key={t}>{t}</li>)}</ol></div>}
      <div className="playlist">{s.match.roundOrder.map(id => <span key={id} className={id === r?.id ? 'on' : ''}>{s.match.rounds[id].title}</span>)}</div>
    </section>
  );
}

function TeamPortraits({ s, id, size = 'sm' }: { s: UiSession; id: TeamId; size?: 'sm' | 'md' }) {
  const ids = s.match.teams[id].hostPersonaIds;
  return ids.length ? <div className="host-strip">{ids.map(hid => <HostPortrait key={hid} size={size} featured host={s.hosts.find(h => h.id === hid)} />)}</div> : null;
}

function SpecialBanner({ s }: { s: UiSession }) {
  const b = specialBanner(s.record.control, s.match);
  if (!b) return null;
  return b.kind === 'comeback'
    ? <div className="special-row"><Art className="special-banner" src={COMEBACK_BANNER} /><span className={`chip team-${b.teamId}`}>{s.match.teams[b.teamId].name} · comeback attempt</span></div>
    : <div className="special-row"><Art className="special-banner" src={DAILY_DOUBLE_BANNER} /><span className="chip gold">Daily Double</span></div>;
}

function Game({ s }: { s: UiSession }) {
  const m = s.match, r = m.currentRoundId ? m.rounds[m.currentRoundId] : null, q = m.publicQuestion;
  const mod = r ? GAME_RENDERERS[r.gameType] : undefined;
  const winner = s.buzz.winner, winTeam = winner ? m.teams[winner.teamId] : null;
  const winPlayer = winner ? m.players[winner.playerUid] : null;
  if (!q) return <section className="scene board-scene"><div className="eyebrow">{r?.title}</div><SpecialBanner s={s} />{mod?.idle(s)}</section>;
  const canBuzz = r ? !!GAME_REGISTRY[r.gameType]?.canBuzz : false;
  const held = m.phase === 'question' && !q.prompt;
  const subject = s.hosts.find(h => h.id === q.subjectHostId);
  const passedTo = s.record.control.passedTo;
  const passBanner = passedTo && m.phase === 'locked' ? <div className={`winner-banner team-${passedTo}`}><span>↪ {m.teams[passedTo].name}</span><small>second chance to answer</small></div> : null;
  const art = questionArt(m, winner?.teamId ?? null, canBuzz);
  const jeo = r?.gameType === 'jeopardy' ? s.record.control.jeopardy : undefined;
  const turnBanner = jeo?.turn && m.phase === 'question' ? <div className={`winner-banner team-${jeo.turn}`}><span>🎯 {m.teams[jeo.turn].name}</span><small>{jeo.hintTotal ? 'read the clues and answer' : 'your question — answer out loud'}</small></div> : null;
  return (
    <section className="scene question">
      <div className="q-head"><span className="chip">{q.category ?? r?.title}</span><SpecialBanner s={s} /><span className="chip gold">{q.basePoints} pts</span>
        {canBuzz && <span className={`chip buzz-state ${s.buzz.open ? 'open' : 'closed'}`}>{winner ? 'LOCKED' : s.buzz.open ? 'BUZZERS OPEN' : 'BUZZERS CLOSED'}</span>}</div>
      <div className="q-body">{mod?.media(s)}{held ? <h1 className="prompt">{r?.gameType === 'photo' ? 'Get your phones ready…' : `${subject?.displayName ?? 'Your host'}’s question is coming…`}</h1> : <h1 className={`prompt ${q.prompt.length > 110 ? 'xl' : q.prompt.length > 55 ? 'long' : ''}`}>{q.prompt}</h1>}
        {art.kind === 'waiting' && <div className="think-corner" aria-hidden><Art className="think-pose" src={asset('characters/poses/sejal_thinking.webp')} /><Art className="think-icon" src={asset('ui/icons/thinking.webp')} /></div>}</div>
      {m.revealedAnswer && <div className="answer-banner pop">{m.revealedAnswer}</div>}
      {turnBanner && <div className="result-row">{jeo?.turn && <TeamPortraits s={s} id={jeo.turn} />}{turnBanner}</div>}
      {!(art.kind === 'result' || art.kind === 'buzzed') && passBanner && <div className="result-row">{passBanner}</div>}
      {(art.kind === 'result' || art.kind === 'buzzed') && (
        <div className="result-row">
          {teamArtMatches(m.teams[art.teamId])
            ? <Art key={`${art.kind}${art.teamId}${art.kind === 'result' && art.correct}`} className={`result-art ${art.kind === 'result' && !art.correct ? 'shake' : 'bounce'}`}
            src={art.kind === 'result' ? TEAM_ART(art.teamId)[art.correct ? 'correct' : 'incorrect'] : TEAM_ART(art.teamId).buzzed}
            alt={art.kind === 'result' ? `${m.teams[art.teamId].name} ${art.correct ? 'correct' : 'incorrect'}` : ''} />
            : <TeamPortraits s={s} id={art.teamId} />}
          {winTeam && art.kind === 'buzzed' && <div className={`winner-banner team-${winner!.teamId}`}><span>🔔 {winTeam.name}</span><small>{winPlayer?.displayName} buzzed first</small></div>}
          {passBanner}
          {art.kind === 'result' && <div className={`winner-banner result team-${art.teamId}`}><span>{m.teams[art.teamId].name}</span><small>{art.correct ? 'answered correctly' : 'answered incorrectly'}</small></div>}
        </div>
      )}
    </section>
  );
}

function Winner({ s }: { s: UiSession }) {
  const { A, B } = s.match.teams, { tie, winner } = matchOutcome(s.match), w = winner === 'A' ? A : B;
  return (
    <section className="scene center winner-scene">
      <Confetti />
      {(tie ? bothTeamArtsMatch(s.match) : teamArtMatches(w))
        ? <Art className="victory-art bounce" src={tie ? TIE_ART : TEAM_ART(winner!).winner} alt={tie ? "It's a tie" : `${w.name} wins`} eager />
        : tie ? <div className="winner-portraits"><TeamPortraits s={s} id="A" size="md" /><TeamPortraits s={s} id="B" size="md" /></div> : <TeamPortraits s={s} id={winner!} size="md" />}
      <div className="eyebrow">FINAL RESULT</div>
      <h1 className="rise">{tie ? <>It's a <em>tie!</em></> : <><em>{w.name}</em> wins!</>}</h1>
      <ScoreBar variant="tv" s={s} highlight={winner} />
    </section>
  );
}

export default function TV() {
  const { sessionId = '' } = useParams();
  const { state: s, error, conn } = useLiveSession(sessionId);
  const test = useBuzzerTest(sessionId);
  useTvAudioEvents(sessionId, s, conn, test.snap);
  if (!s) return <main className="tv"><Gate state={s} error={error} /></main>;
  const screen = s.match.screenId;
  return (
    <main className="tv">
      <AudioControls />
      {conn !== 'live' && <div className="tv-conn"><ConnBadge conn={conn} /></div>}
      {test.active && s.match.screenId === 'lobby' && <TvTestOverlay s={s} snap={test.snap} error={test.error} />}
      <div key={screen} className="screen-in">
        {screen === 'welcome' && <Welcome />}
        {screen === 'lobby' && <Lobby s={s} sessionId={sessionId} />}
        {screen === 'team-reveal' && <TeamReveal s={s} />}
        {screen === 'round-intro' && <RoundIntro s={s} />}
        {screen === 'game' && <Game s={s} />}
        {screen === 'winner' && <Winner s={s} />}
      </div>
      {screen !== 'winner' && screen !== 'welcome' && <footer className="tv-foot"><ScoreBar variant="tv" s={s} highlight={s.buzz.winner?.teamId} /></footer>}
    </main>
  );
}
