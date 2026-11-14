import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { HostPersona, TeamId } from '../shared/types';
import { portraitFallback } from './visualState';
import type { Conn, UiSession } from './liveSession';

export function HostPortrait({ host, size = 'md', label = true, featured = false }: { host?: HostPersona; size?: 'sm' | 'md' | 'lg'; label?: boolean; featured?: boolean }) {
  if (!host) return null;
  return (
    <figure className={`portrait ${size} ${featured ? 'featured' : ''}`}>
      <img src={host.imagePath} alt={host.displayName} onError={e => { const f = portraitFallback(host.id); if (!e.currentTarget.src.endsWith(f)) e.currentTarget.src = f; }} />
      {featured && <span className="host-badge">HOST</span>}
      {label && <figcaption>{host.displayName}</figcaption>}
    </figure>
  );
}

/** Team member pill: round initial avatar + name. Deliberately unlike the framed host caricatures. */
export function PlayerChip({ name, teamId }: { name: string; teamId: TeamId }) {
  return <li className={`player-chip team-${teamId} pop`}><span className="avatar" aria-hidden>{(name.trim()[0] ?? '?').toUpperCase()}</span><span className="pname">{name}</span></li>;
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

/** QR generated locally (no network call) from the current session's join URL. */
export function JoinPanel({ sessionId }: { sessionId: string }) {
  const url = joinUrl(sessionId);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 640, color: { dark: '#0d1020', light: '#ffffff' } })
      .then(d => { if (live) setQr(d); }).catch(() => { if (live) setQr(null); });
    return () => { live = false; };
  }, [url]);
  return (
    <div className="join-panel">
      <div className="qr-box">{qr ? <img src={qr} alt={`QR code to join: ${url}`} /> : <span>QR…</span>}</div>
      <div className="eyebrow">SCAN TO JOIN</div>
      <div className="join-code">{sessionId}</div>
      <div className="join-url">{url.replace(/^https?:\/\//, '')}</div>
    </div>
  );
}

export function Confetti({ count = 60 }: { count?: number }) {
  const [bits] = useState(() => Array.from({ length: count }, (_, i) => ({ i, left: Math.random() * 100, delay: Math.random() * 3, dur: 3 + Math.random() * 3, hue: Math.floor(Math.random() * 360) })));
  return <div className="confetti" aria-hidden>{bits.map(b => <i key={b.i} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, background: `hsl(${b.hue} 90% 60%)` }} />)}</div>;
}

export function ConnBadge({ conn }: { conn: Conn }) {
  const label = { live: '● Live', connecting: '◌ Connecting…', offline: '○ Offline – reconnecting' }[conn];
  return <span className={`conn ${conn === 'live' ? 'on' : 'off'}`}>{label}</span>;
}

/** Loading / error / missing-session states shared by all three clients. Returns null when ready. */
export function Gate({ state, error }: { state: UiSession | null | undefined; error: string | null }) {
  if (error) return <div className="gate"><h2>Can't reach the game</h2><p>{error}</p><small>Check .env.local Firebase config and network; the page keeps retrying.</small></div>;
  if (state === undefined) return <div className="gate"><h2>Connecting…</h2></div>;
  if (state === null) return <div className="gate"><h2>Session not found</h2><p>Check the room code, or ask the host to create the session.</p></div>;
  return null;
}
