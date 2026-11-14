import type { ReactNode } from 'react';
import { HostPortrait } from '../common';
import { useQuestionImage } from '../useQuestionImage';
import type { UiSession } from '../liveSession';
import type { TeamId } from '../../shared/types';
import { clock, useCountdown } from '../useCountdown';

/** Reusable renderer per registered gameType. Public data only — never answers. */
export interface GameRenderer {
  /** Extra media for the question slide (portrait, flag, ...). */
  media(s: UiSession): ReactNode;
  /** Shown when no question is open (e.g. Jeopardy board). */
  idle(s: UiSession): ReactNode;
}

/** Rules shown on the TV before a game starts. */
export const HOW_TO_PLAY: Record<string, { tagline: string; steps: string[] }> = {
  rapid: {
    tagline: 'Answer as many as you can before time runs out!',
    steps: ['Each team gets the same countdown, one team at a time.', 'Sejal fires questions at you — answer out loud, as fast as you can.', 'Every correct answer earns points. A wrong answer just moves on — no passing to the other team.', 'The best round to catch up!'],
  },
  jeopardy: {
    tagline: 'Pick a tile. Trust your brain.',
    steps: ['Teams take turns choosing a category and a point value from the board.', 'No buzzers — the team that chose answers out loud to Sejal.', 'Wrong answer? It passes to the other team for a second chance (usually for fewer points).', 'Every tile gets used once. The board ends when it’s cleared.'],
  },
  trivia: {
    tagline: 'How well do you know your hosts?',
    steps: ['Sejal picks a host — their caricature appears, then the question.', 'Hit the buzzer on your phone. First team to buzz answers first.', 'Correct = full points. Wrong = the question passes to the other team.', 'The second team can still win points — the host decides how many.'],
  },
  photo: {
    tagline: 'Fast fingers, faster camera roll.',
    steps: ['A word appears on the TV — like “sunset”.', 'Buzz, then run to Sejal with a matching photo from your gallery.', 'Don’t search after buzzing — have it ready the moment you press!', 'Correct = points. If your team can’t show one, the other team gets a go at full points.'],
  },
};

/** Picture for image-based questions (flags, memes). Renders nothing when the question has no picture. */
function QuestionImage({ s, fallback }: { s: UiSession; fallback?: ReactNode }) {
  const src = useQuestionImage(s.match.sessionId, s.match.publicQuestion);
  return src ? <img className="q-img" src={src} alt="Question picture" /> : <>{fallback ?? null}</>;
}

/** Guess-the-character clues: revealed ones show their text, the rest stay locked until the host reveals them. */
function HintList({ s }: { s: UiSession }) {
  const j = s.record.control.jeopardy, total = j?.hintTotal ?? 0, shown = j?.hints ?? [];
  if (!total) return null;
  return (
    <ol className="hint-list">{Array.from({ length: total }, (_, i) => shown[i]
      ? <li key={i} className="hint on" style={{ animationDelay: '0s' }}><b>{i + 1}</b><span>{shown[i]}</span></li>
      : <li key={i} className="hint"><b>{i + 1}</b><span>?</span></li>)}</ol>
  );
}

const waiting = <div className="waiting"><h2>Next question coming up…</h2></div>;

export const GAME_RENDERERS: Record<string, GameRenderer> = {
  trivia: {
    media: s => <HostPortrait size="lg" host={s.hosts.find(h => h.id === s.match.publicQuestion?.subjectHostId)} />,
    idle: () => waiting,
  },
  flags: {
    media: s => <QuestionImage s={s} fallback={<div className="flag-img placeholder">🏳️<small>NO PICTURE ADDED</small></div>} />,
    idle: () => waiting,
  },
  photo: {
    media: () => <div className="photo-icon" aria-hidden>📸</div>,
    idle: () => waiting,
  },
  rapid: {
    media: () => null,
    idle: s => <RapidScreen s={s} />,
  },
  jeopardy: {
    media: s => <><QuestionImage s={s} /><HintList s={s} /></>,
    idle: s => <JeopardyBoard s={s} />,
  },
};

/** Small round face of a team (first assigned host), for "who won this tile". */
function TeamFace({ s, id }: { s: UiSession; id: TeamId }) {
  const host = s.hosts.find(h => h.id === s.match.teams[id].hostPersonaIds[0]);
  return <span className={`tface team-${id}`} title={s.match.teams[id].name}>{host ? <img src={host.imagePath} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} /> : id}</span>;
}

export function JeopardyBoard({ s, onPick, compact }: { s: UiSession; onPick?: (tileId: string) => void; compact?: boolean }) {
  const { categories, points, tiles } = s.board;
  if (!tiles.length) return <div className="waiting"><h2>Board not published yet</h2></div>;
  const results = s.record.control.jeopardy?.results ?? {};
  const picker = s.record.control.jeopardy?.picker;
  const left = tiles.filter(t => !s.match.completedQuestionIds[t.id]).length;
  return (
    <div className={`jwrap ${compact ? 'compact' : ''}`}>
      {!compact && <div className="jbar">
        {left === 0 ? <span className="chip gold">Board cleared! 🎉</span> : picker && <span className={`chip pick-chip team-${picker}`}>{s.match.teams[picker].name} <em>choose a tile</em></span>}
        <span className="jleft">{left} of {tiles.length} left</span>
      </div>}
      <div className="jboard" style={{ gridTemplateColumns: `repeat(${categories.length}, 1fr)`, gridTemplateRows: `auto repeat(${points.length}, 1fr)` }}>
        {categories.map((c, i) => <div key={'h' + c} className="jhead" style={{ animationDelay: `${i * 0.08}s` }}>{c}</div>)}
        {points.map(p => categories.map((c, ci) => {
          const tile = tiles.find(t => t.category === c && t.points === p);
          if (!tile) return <div key={c + p} className="jtile empty" />;
          const done = !!s.match.completedQuestionIds[tile.id], res = results[tile.id], won = (['A', 'B'] as TeamId[]).filter(id => (res?.[id] ?? 0) > 0);
          return (
            <button key={tile.id} disabled={done || !onPick} className={`jtile ${done ? 'done' : ''}`} style={{ animationDelay: `${0.25 + ci * 0.06 + points.indexOf(p) * 0.05}s` }} onClick={() => onPick?.(tile.id)}>
              {done
                ? <span className="jres">{won.length ? won.map(id => <span key={id} className="jwon"><TeamFace s={s} id={id} /><b>+{res![id]}</b></span>) : <span className="jnone">no points</span>}</span>
                : <span className="jpts">{p}</span>}
            </button>
          );
        }))}
      </div>
    </div>
  );
}

/** TV view for Rapid Fire: big countdown, live tally for the team that's up, and both teams' results. */
export function RapidScreen({ s }: { s: UiSession }) {
  const id = s.match.currentRoundId ?? '', r = s.record.control.rapid?.[id];
  const left = useCountdown(r);
  if (!r) return <div className="waiting"><h2>Rapid Fire</h2></div>;
  const cur = r.current, low = r.status === 'running' && left <= 10000, over = r.status === 'running' && left <= 0;
  return (
    <div className="rapid">
      <div className="rapid-top">
        {cur ? <span className={`chip pick-chip team-${cur}`}>{s.match.teams[cur].name} <em>{r.status === 'ready' ? 'is up next' : 'is up'}</em></span> : <span className="chip gold">Rapid Fire complete 🎉</span>}
        <span className="jleft">{r.perCorrect} pts per correct answer</span>
      </div>
      {(r.teams.A.done || r.teams.B.done) && <div className="rapid-pills">{(['A', 'B'] as TeamId[]).filter(t => r.teams[t].done).map(t =>
        <span key={t} className={`chip rapid-pill team-${t}`}>{s.match.teams[t].name}: <b>+{r.teams[t].points}</b> <small>({r.teams[t].correct} ✓ · {r.teams[t].wrong} ✗)</small></span>)}</div>}
      {cur && <div className={`rapid-clock ${r.total > 0 ? 'small' : ''} ${low ? 'low' : ''} ${over ? 'over' : ''} ${r.status}`} aria-live="off">
        {over ? 'TIME!' : clock(left)}
        {r.status === 'paused' && <small>paused</small>}{r.status === 'ready' && <small>get ready…</small>}
      </div>}
      {cur && r.status === 'running' && r.prompt && <h1 key={r.cursor} className={`prompt rapid-q ${r.prompt.length > 90 ? 'long' : ''}`}>{r.prompt}</h1>}
      {cur && r.status === 'running' && r.total > 0 && !r.prompt && <h1 className="prompt rapid-q">That was the last question!</h1>}
      {cur && r.status !== 'ready' && <div className="rapid-tally"><span className="ok">✓ {r.teams[cur].correct}</span><span className="no">✗ {r.teams[cur].wrong}</span></div>}
    </div>
  );
}
