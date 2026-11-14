import type { CSSProperties, ReactNode } from 'react';

// Fixed, decorative, non-interactive. Deterministic layout so renders are stable; transform-only animation to stay cheap on a TV.
const SHAPES: { k: 'dot' | 'ring' | 'tri' | 'star' | 'bar'; x: number; y: number; s: number; c: string; d: number; t: number }[] = [
  { k: 'dot', x: 6, y: 12, s: 22, c: '#ff4fa3', d: 0, t: 9 }, { k: 'ring', x: 18, y: 72, s: 46, c: '#4cf0d0', d: 1.2, t: 11 },
  { k: 'tri', x: 30, y: 20, s: 34, c: '#ffd93d', d: .6, t: 10 }, { k: 'star', x: 44, y: 84, s: 40, c: '#ffffff', d: 2, t: 8 },
  { k: 'bar', x: 56, y: 10, s: 54, c: '#7c5cff', d: 1, t: 12 }, { k: 'dot', x: 68, y: 66, s: 26, c: '#ffb703', d: 2.4, t: 9 },
  { k: 'ring', x: 82, y: 18, s: 52, c: '#ff4fa3', d: .3, t: 13 }, { k: 'tri', x: 92, y: 78, s: 38, c: '#4cf0d0', d: 1.8, t: 10 },
  { k: 'star', x: 10, y: 44, s: 30, c: '#ffd93d', d: 3, t: 9 }, { k: 'bar', x: 36, y: 52, s: 44, c: '#ff4fa3', d: .9, t: 11 },
  { k: 'dot', x: 74, y: 40, s: 18, c: '#4cf0d0', d: 2.7, t: 8 }, { k: 'star', x: 96, y: 46, s: 34, c: '#ff8fd0', d: 1.5, t: 12 },
  { k: 'ring', x: 50, y: 36, s: 30, c: '#ffd93d', d: 3.3, t: 14 }, { k: 'tri', x: 4, y: 90, s: 30, c: '#7c5cff', d: .4, t: 10 },
  { k: 'dot', x: 62, y: 92, s: 24, c: '#ff4fa3', d: 2.1, t: 9 }, { k: 'bar', x: 88, y: 92, s: 40, c: '#ffd93d', d: 1.1, t: 12 },
];

export function PartyBackground() {
  return (
    <div className="party-bg" aria-hidden>
      <div className="party-beams" />
      <div className="party-dots" />
      {SHAPES.map((p, i) => <i key={i} className={`pshape ${p.k}`} style={{ left: `${p.x}%`, top: `${p.y}%`, '--s': `${p.s}px`, '--c': p.c, animationDelay: `${-p.d}s`, animationDuration: `${p.t}s` } as CSSProperties} />)}
    </div>
  );
}

/** Wraps a route (TV, players, landing) with the party backdrop. Host console is intentionally left plain. */
export function Party({ children }: { children: ReactNode }) {
  return <><PartyBackground />{children}</>;
}
