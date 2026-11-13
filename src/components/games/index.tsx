import type { ReactNode } from 'react';
import { HostPortrait } from '../common';
import type { UiSession } from '../sessionAdapter';

/** Reusable renderer per registered gameType. Public data only — never answers. */
export interface GameRenderer {
  /** Extra media for the question slide (portrait, flag, ...). */
  media(s: UiSession): ReactNode;
  /** Shown when no question is open (e.g. Jeopardy board). */
  idle(s: UiSession): ReactNode;
}
export const jeopardyTileId = (ci: number, pi: number) => `j-${ci}-${pi}`;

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
  const { categories, points } = s.board;
  return (
    <div className="jboard" style={{ gridTemplateColumns: `repeat(${categories.length}, 1fr)` }}>
      {categories.map((c, ci) => <div key={'h' + ci} className="jhead">{c}</div>)}
      {points.map((p, pi) => categories.map((_, ci) => {
        const id = jeopardyTileId(ci, pi), done = !!s.match.completedQuestionIds[id];
        return <button key={id} disabled={done || !onPick} className={`jtile ${done ? 'done' : ''}`} onClick={() => onPick?.(id)}>{done ? '' : p}</button>;
      }))}
    </div>
  );
}
