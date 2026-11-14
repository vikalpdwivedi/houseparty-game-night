import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Art } from '../components/Art';
import { WELCOME_ART } from '../components/visualState';
import { HostPortrait } from '../components/common';
import { HOST_PERSONAS } from '../components/liveSession';

/** Landing page: enter a room code, pick the client role. */
export default function Landing() {
  const [code, setCode] = useState('');
  const nav = useNavigate();
  const go = (role: string) => code.trim() && nav(`/${role}/${encodeURIComponent(code.trim())}`);
  return (
    <main className="shell landing">
      <Art className="landing-bg" src={WELCOME_ART} eager />
      <div className="eyebrow">NOV 14 · GAME NIGHT</div>
      <h1>Welcome to <em>Game Night</em></h1>
      <div className="characters">{HOST_PERSONAS.map(h => <HostPortrait key={h.id} host={h} size="sm" />)}</div>
      <input className="name-input" style={{ maxWidth: 360 }} placeholder="Room code" value={code} onChange={e => setCode(e.target.value)} />
      <nav>
        <button className="cta" disabled={!code.trim()} onClick={() => go('tv')}>TV Display</button>
        <button className="cta alt" disabled={!code.trim()} onClick={() => go('host')}>Host Controls</button>
        <button className="cta alt" disabled={!code.trim()} onClick={() => go('join')}>Join Team</button>
      </nav>
    </main>
  );
}
