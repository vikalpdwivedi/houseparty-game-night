import { Link } from 'react-router-dom';
import { HostPortrait } from '../components/common';
import { getAdapter, useSession } from '../components/sessionAdapter';

/** Landing page: picks the client role. */
export default function Landing() {
  const { state: s } = useSession();
  return (
    <main className="shell">
      <div className="eyebrow">NOV 14 · GAME NIGHT</div>
      <h1>Welcome to <em>Game Night</em></h1>
      <div className="characters">{s?.hosts.map(h => <HostPortrait key={h.id} host={h} size="sm" />)}</div>
      <nav>
        <Link className="cta" to="/tv/DEMO123">TV Display</Link>
        <Link className="cta alt" to="/host/DEMO123">Host Controls</Link>
        <Link className="cta alt" to="/join/DEMO123">Join Team</Link>
      </nav>
      <small>Demo mode · mock data in this browser only · <button className="link" onClick={() => { getAdapter().resetAll(); }}>reset demo</button></small>
    </main>
  );
}
