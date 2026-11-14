import type { ReactNode } from 'react';
import { HostPortrait } from '../common';
import { useQuestionImage } from '../useQuestionImage';
import type { UiSession } from '../liveSession';

/** Reusable renderer per registered gameType. Public data only — never answers. */
export interface GameRenderer {
  /** Extra media for the question slide (portrait, flag, ...). */
  media(s: UiSession): ReactNode;
  /** Shown when no question is open (e.g. Jeopardy board). */
  idle(s: UiSession): ReactNode;
}

/** Rules shown on the TV before a game starts. */
export const HOW_TO_PLAY: Record<string, { tagline: string; steps: string[] }> = {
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
  jeopardy: {
    media: s => <QuestionImage s={s} />,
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
