import type { ReactNode } from 'react';
import { HostPortrait } from '../common';
import type { UiSession } from '../liveSession';

/** Reusable renderer per registered gameType. Public data only — never answers. */
export interface GameRenderer {
  /** Extra media for the question slide (portrait, flag, ...). */
  media(s: UiSession): ReactNode;
  /** Shown when no question is open (e.g. Jeopardy board). */
  idle(s: UiSession): ReactNode;
}

const waiting = <div className="waiting"><h2>Next question coming up…</h2></div>;

export const GAME_RENDERERS: Record<string, GameRenderer> = {
  trivia: {
    media: s => <HostPortrait size="lg" host={s.hosts.find(h => h.id === s.match.publicQuestion?.subjectHostId)} />,
    idle: () => waiting,
  },
  flags: {
    media: s => (s.match.publicQuestion?.imageUrl
      ? <img className="flag-img" src={s.match.publicQuestion.imageUrl} alt="Flag" />
      : <div className="flag-img placeholder">🏳️<small>FLAG PLACEHOLDER</small></div>),
    idle: () => waiting,
  },
  jeopardy: {
    media: () => null,
    idle: s => <JeopardyBoard s={s} />,
  },
};

export function JeopardyBoard({ s, onPick }: { s: UiSession; onPick?: (tileId: string) => void }) {
  const { categories, points, tiles } = s.board;
  if (!tiles.length) return <div className="waiting"><h2>Board not published yet</h2></div>;
  return (
    <div className="jboard" style={{ gridTemplateColumns: `repeat(${categories.length}, 1fr)`, gridTemplateRows: `auto repeat(${points.length}, 1fr)` }}>
      {categories.map(c => <div key={'h' + c} className="jhead">{c}</div>)}
      {points.map(p => categories.map(c => {
        const tile = tiles.find(t => t.category === c && t.points === p);
        if (!tile) return <div key={c + p} className="jtile done" />;
        const done = !!s.match.completedQuestionIds[tile.id];
        return <button key={tile.id} disabled={done || !onPick} className={`jtile ${done ? 'done' : ''}`} onClick={() => onPick?.(tile.id)}>{done ? '' : p}</button>;
      }))}
    </div>
  );
}
