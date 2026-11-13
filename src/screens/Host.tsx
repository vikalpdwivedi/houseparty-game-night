import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ScoreBar } from '../components/common';
import { JeopardyBoard, jeopardyTileId } from '../components/games';
import { comebackEligible, useSession, type HostQuestionDraft, type SessionAdapter, type UiSession } from '../components/sessionAdapter';
import type { ScreenId, TeamId } from '../shared/types';

const SCREENS: ScreenId[] = ['welcome', 'lobby', 'team-reveal', 'round-intro', 'game', 'winner'];
const TEAMS: TeamId[] = ['A', 'B'];

export default function Host() {
  const { sessionId } = useParams();
  const { adapter, state: s } = useSession();
  const [tab, setTab] = useState<'live' | 'teams' | 'editor'>('live');
  if (!s) return <main className="host"><h2>Connecting…</h2></main>;
  return (
    <main className="host">
      <header className="host-top">
        <div><div className="eyebrow">HOST CONSOLE · {sessionId}</div><h2>Sejal's Control Room</h2></div>
        <ScoreBar s={s} highlight={s.buzz.winner?.teamId} />
      </header>
      <p className="warn">⚠ Mock mode: sign-in is not wired yet. Real host actions must be enforced by Firebase Auth + DB rules, not by this UI.</p>
      <nav className="tabs">{(['live', 'teams', 'editor'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'live' ? 'Live' : t === 'teams' ? 'Teams & Score' : 'Question Editor'}</button>)}</nav>
      {tab === 'live' && <Live s={s} a={adapter} />}
      {tab === 'teams' && <Teams s={s} a={adapter} />}
      {tab === 'editor' && <Editor s={s} a={adapter} />}
    </main>
  );
}

function Live({ s, a }: { s: UiSession; a: SessionAdapter }) {
  const m = s.match, order = m.roundOrder, cur = m.currentRoundId, idx = cur ? order.indexOf(cur) : -1;
  const round = cur ? m.rounds[cur] : null, q = m.publicQuestion;
  const questions = round ? a.listQuestions(round.id) : [];
  const winner = s.buzz.winner;
  const goRound = (i: number) => order[i] && a.selectRound(order[i]);
  return (
    <>
      <section className="panel"><h3>Flow</h3>
        <div className="row">{SCREENS.map(sc => <button key={sc} className={m.screenId === sc ? 'on' : ''} onClick={() => a.setScreen(sc)}>{sc}</button>)}</div>
        <div className="row">
          <button disabled={idx <= 0} onClick={() => goRound(idx - 1)}>◀ Back</button>
          <select value={cur ?? ''} onChange={e => e.target.value && a.selectRound(e.target.value)}>
            <option value="">Choose game…</option>{order.map(id => <option key={id} value={id}>{m.rounds[id].title}</option>)}
          </select>
          <button disabled={idx >= order.length - 1} onClick={() => goRound(idx + 1)}>Next ▶</button>
        </div>
      </section>

      <section className="panel"><h3>Buzzer &amp; question {q && <small>· {q.id} ({q.basePoints} pts)</small>}</h3>
        {q ? <>
          <p className="prompt-sm">{q.prompt}</p>
          <p>Host-only answer: <b>{a.hostAnswer(q.id) ?? '—'}</b></p>
          <div className="row">
            <button className="go" disabled={s.buzz.open || !!winner} onClick={() => a.setBuzzerOpen(true)}>Open buzzers</button>
            <button disabled={!s.buzz.open} onClick={() => a.setBuzzerOpen(false)}>Close</button>
            <button className="warn-btn" onClick={() => a.resetBuzzer()}>Reset &amp; reopen</button>
            <button onClick={() => a.reveal()}>Reveal answer</button>
          </div>
          <p className="status">{winner ? <>🔔 <b>{m.teams[winner.teamId].name}</b> – {m.players[winner.playerUid]?.displayName} buzzed first</> : s.buzz.open ? 'Buzzers OPEN – waiting…' : 'Buzzers closed'}</p>
          <div className="row"><span>Award:</span>
            {TEAMS.map(t => <span key={t} className="pair">
              <button className="go" onClick={() => a.mark(t, true)}>✓ {m.teams[t].name}</button>
              <button className="bad" onClick={() => a.mark(t, false)}>✗ {m.teams[t].name}</button>
            </span>)}
            <button onClick={() => a.undoLast()}>↶ Undo last</button>
          </div>
          <div className="row">{TEAMS.map(t => <label key={t} className="check"><input type="checkbox" disabled={!comebackEligible(s, t) && s.armedComeback !== t} checked={s.armedComeback === t} onChange={e => a.armComeback(e.target.checked ? t : null)} />Comeback card: {m.teams[t].name}{comebackEligible(s, t) ? ' (eligible)' : ''}</label>)}</div>
        </> : <p>No question open. Pick one below.</p>}
      </section>

      {round && <section className="panel"><h3>{round.title} – pick question</h3>
        {round.gameType === 'jeopardy'
          ? <JeopardyBoard s={s} onPick={tid => { const found = questions.find(x => x.id === tid); if (found) a.openQuestion(found); }} />
          : <div className="qlist">{questions.map(x => <button key={x.id} disabled={!!m.completedQuestionIds[x.id]} className={q?.id === x.id ? 'on' : ''} onClick={() => a.openQuestion(x)}>{x.prompt}</button>)}</div>}
        <small>Tiles use ids like {jeopardyTileId(0, 0)}; completed tiles stay disabled.</small>
      </section>}
    </>
  );
}

function Teams({ s, a }: { s: UiSession; a: SessionAdapter }) {
  const [delta, setDelta] = useState(100);
  const players = Object.values(s.match.players), c = s.comeback;
  return (
    <>
      <section className="panel"><h3>Rosters</h3>
        <div className="two">{TEAMS.map(t => <div key={t}>
          <input className="name-input sm" value={s.match.teams[t].name} onChange={e => a.renameTeam(t, e.target.value)} />
          <ul>{players.filter(p => p.teamId === t).map(p => <li key={p.uid}>{p.displayName} <button onClick={() => a.movePlayer(p.uid, t === 'A' ? 'B' : 'A')}>move →</button></li>)}</ul>
        </div>)}</div>
        {!players.length && <small>No players yet – open /join/DEMO123 in another tab.</small>}
      </section>
      <section className="panel"><h3>Manual score override</h3>
        <div className="row"><input type="number" step={50} value={delta} onChange={e => setDelta(+e.target.value)} />
          {TEAMS.map(t => <span key={t} className="pair"><button onClick={() => a.manualScore(t, delta)}>+ {s.match.teams[t].name}</button><button onClick={() => a.manualScore(t, -delta)}>− {s.match.teams[t].name}</button></span>)}</div>
        <button onClick={() => a.undoLast()}>↶ Undo last score event</button>
      </section>
      <section className="panel"><h3>Comeback card</h3>
        <label className="check"><input type="checkbox" checked={c.enabled} onChange={e => a.setComeback({ enabled: e.target.checked })} />Enabled</label>
        <div className="row">
          <label>Min deficit <input type="number" value={c.minDeficit} onChange={e => a.setComeback({ minDeficit: +e.target.value })} /></label>
          <label>Min % behind <input type="number" value={c.minPercentBehind} onChange={e => a.setComeback({ minPercentBehind: +e.target.value })} /></label>
          <label>Max extra bonus <input type="number" value={c.maxBonus} onChange={e => a.setComeback({ maxBonus: +e.target.value })} /></label>
        </div>
      </section>
    </>
  );
}

function Editor({ s, a }: { s: UiSession; a: SessionAdapter }) {
  const [roundId, setRoundId] = useState(s.match.roundOrder[0]);
  const [editing, setEditing] = useState<HostQuestionDraft | null>(null);
  const [, bump] = useState(0);
  const list = a.listQuestions(roundId);
  const blank = (): HostQuestionDraft => ({ id: `q-${Date.now()}`, roundId, prompt: '', answer: '', basePoints: 100 });
  return (
    <section className="panel"><h3>Private question editor</h3>
      <p className="warn">Placeholder UI over the mock bank. Real bank lives at a host-only RTDB path; never commit real questions.</p>
      <select value={roundId} onChange={e => { setRoundId(e.target.value); setEditing(null); }}>{s.match.roundOrder.map(id => <option key={id} value={id}>{s.match.rounds[id].title}</option>)}</select>
      <div className="qlist">{list.map(x => <button key={x.id} onClick={() => setEditing(x)}>{x.category ? x.category + ' · ' : ''}{x.prompt}</button>)}<button className="go" onClick={() => setEditing(blank())}>＋ New question</button></div>
      {editing && <div className="editor">
        <label>Prompt<textarea value={editing.prompt} onChange={e => setEditing({ ...editing, prompt: e.target.value })} /></label>
        <label>Answer (host only)<input value={editing.answer} onChange={e => setEditing({ ...editing, answer: e.target.value })} /></label>
        <label>Points<input type="number" value={editing.basePoints} onChange={e => setEditing({ ...editing, basePoints: +e.target.value })} /></label>
        <label>Category<input value={editing.category ?? ''} onChange={e => setEditing({ ...editing, category: e.target.value || undefined })} /></label>
        <label>Subject host<select value={editing.subjectHostId ?? ''} onChange={e => setEditing({ ...editing, subjectHostId: e.target.value || undefined })}><option value="">—</option>{s.hosts.map(h => <option key={h.id} value={h.id}>{h.displayName}</option>)}</select></label>
        <button className="go" onClick={() => { a.saveQuestion(editing); setEditing(null); bump(n => n + 1); }}>Save</button>
      </div>}
    </section>
  );
}
