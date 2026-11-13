import { useEffect, useState } from 'react';
import type { HostPersona, TeamId } from '../shared/types';
import type { UiSession } from './sessionAdapter';

export function HostPortrait({ host, size = 'md', label = true }: { host?: HostPersona; size?: 'sm' | 'md' | 'lg'; label?: boolean }) {
  if (!host) return null;
  return (
    <figure className={`portrait ${size}`}>
      <img src={host.imagePath} alt={host.displayName} />
      {label && <figcaption>{host.displayName}</figcaption>}
    </figure>
  );
}

export function ScoreBar({ s, highlight }: { s: UiSession; highlight?: TeamId | null }) {
  const t = s.match.teams;
  return (
    <div className="scorebar">
      {(['A', 'B'] as TeamId[]).map(id => (
        <div key={id} className={`team-score team-${id} ${highlight === id ? 'hot' : ''}`}>
          <span>{t[id].name}</span><b key={t[id].score} className="pop">{t[id].score}</b>
        </div>
      ))}
    </div>
  );
}

export function joinUrl(sessionId: string) { return `${location.origin}/join/${sessionId}`; }

/** Local QR generation skipped (no dependency): big join URL + code fallback. */
export function JoinPanel({ sessionId }: { sessionId: string }) {
  return (
    <div className="join-panel">
      <div className="qr-box" aria-label="QR placeholder">QR<br /><small>coming soon</small></div>
      <div><div className="eyebrow">JOIN ON YOUR PHONE</div><div className="join-url">{joinUrl(sessionId)}</div><div className="join-code">Code: {sessionId}</div></div>
    </div>
  );
}

export function Confetti({ count = 60 }: { count?: number }) {
  const [bits] = useState(() => Array.from({ length: count }, (_, i) => ({ i, left: Math.random() * 100, delay: Math.random() * 3, dur: 3 + Math.random() * 3, hue: Math.floor(Math.random() * 360) })));
  return <div className="confetti" aria-hidden>{bits.map(b => <i key={b.i} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, background: `hsl(${b.hue} 90% 60%)` }} />)}</div>;
}

export function useConnection() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}
