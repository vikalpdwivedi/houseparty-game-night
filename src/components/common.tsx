import { useEffect, useRef, useState } from 'react';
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
export function PlayerChip({ name, teamId, tested, flash }: { name: string; teamId: TeamId; tested?: boolean; flash?: boolean }) {
  return <li className={`player-chip team-${teamId} pop ${tested ? 'tested' : ''} ${flash ? 'flash' : ''}`}><span className="avatar" aria-hidden>{(name.trim()[0] ?? '?').toUpperCase()}</span><span className="pname">{name}</span>{tested && <span className="tick" title="Buzzer works">✔</span>}</li>;
}

/** Animates a number toward its target (skipped for reduced-motion users). */
function useCountUp(target: number, ms = 700) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (from.current === target) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { from.current = target; setShown(target); return; }
    const start = performance.now(), a = from.current; let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms), e = 1 - Math.pow(1 - p, 3);
      from.current = Math.round(a + (target - a) * e); setShown(from.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

function TvTeamScore({ s, id, highlight, lead }: { s: UiSession; id: TeamId; highlight: boolean; lead: boolean }) {
  const t = s.match.teams[id], score = useCountUp(t.score);
  const prev = useRef(t.score);
  const [gain, setGain] = useState<{ n: number; k: number } | null>(null);
  useEffect(() => {
    const d = t.score - prev.current; prev.current = t.score;
    if (!d) return;
    setGain({ n: d, k: Date.now() });
    const h = setTimeout(() => setGain(null), 2600);
    return () => clearTimeout(h);
  }, [t.score]);
  return (
    <div className={`tv-score team-${id} ${highlight ? 'hot' : ''} ${lead ? 'lead' : ''}`}>
      <div className="tv-faces" aria-hidden>
        {t.hostPersonaIds.map(hid => { const h = s.hosts.find(x => x.id === hid); return h && <img key={hid} src={h.imagePath} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />; })}
      </div>
      <div className="tv-score-body">
        <span className="tv-score-name">{lead && <i className="crown" aria-label="leading">👑</i>}{t.name}</span>
        <b className="tv-score-num">{score}</b>
      </div>
      {gain && <span key={gain.k} className={`tv-gain ${gain.n < 0 ? 'neg' : ''}`}>{gain.n > 0 ? '+' : ''}{gain.n}</span>}
    </div>
  );
}

export function ScoreBar({ s, highlight, variant }: { s: UiSession; highlight?: TeamId | null; variant?: 'tv' }) {
  const t = s.match.teams;
  if (variant === 'tv') {
    const lead: TeamId | null = t.A.score === t.B.score ? null : t.A.score > t.B.score ? 'A' : 'B';
    return <div className="tv-scorebar">{(['A', 'B'] as TeamId[]).map(id => <TvTeamScore key={id} s={s} id={id} highlight={highlight === id} lead={lead === id} />)}</div>;
  }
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
