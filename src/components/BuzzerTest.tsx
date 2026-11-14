import { useEffect, useRef, useState } from 'react';
import { friendlyError, isPregame, resetBuzzerTest, startBuzzerTest, stopBuzzerTest, testBuzz, type BuzzerTestSnapshot } from '../audio/buzzerTestApi';
import { tvAudio } from '../audio/engine';
import { useAudioState } from '../audio/useTvAudio';
import type { Conn, UiSession } from './liveSession';
import type { TeamId } from '../shared/types';

const TEAMS: TeamId[] = ['A', 'B'];
const nameOf = (s: UiSession, uid?: string) => (uid && s.match.players[uid]?.displayName) || (uid ? 'A player' : '');

function ConfirmCard({ s, team, snap, big }: { s: UiSession; team: TeamId; snap: BuzzerTestSnapshot | null; big?: boolean }) {
  const a = snap?.active ? snap.confirmed[team] : undefined;
  return (
    <div className={`test-team team-${team} ${a ? 'confirmed' : ''} ${big ? 'big' : ''}`}>
      <h3>{s.match.teams[team].name}</h3>
      <div className="test-state" role="status">{a ? <>✔ Confirmed<small>{nameOf(s, a.playerUid)}</small></> : 'Waiting for a buzz…'}</div>
    </div>
  );
}

/** Host console: pre-game only. Uses the agreed Codex service calls, never raw Firebase writes. */
export function HostBuzzerTestPanel({ sid, s, snap, error, offline }: { sid: string; s: UiSession; snap: BuzzerTestSnapshot | null; error: string | null; offline: boolean }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const active = !!snap?.active;
  if (!active && !isPregame(s.record)) return null;
  const run = async (fn: (id: string) => Promise<unknown>) => { setBusy(true); setErr(null); try { await fn(sid); } catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); } };
  const dis = busy || offline;
  return (
    <section className="panel test-panel" aria-label="Buzzer Test">
      <h3>Buzzer Test {active && <span className="chip gold">ACTIVE</span>}</h3>
      <p className="hint">Make sure the <b>TV has sound enabled</b> (Enable Sound button on the TV screen). Each team phone buzzes once per round; the TV plays the team's sound when Firebase confirms it.</p>
      <div className="row">
        <button className="go" disabled={dis || active} onClick={() => run(startBuzzerTest)}>Start Test</button>
        <button disabled={dis || !active} onClick={() => run(resetBuzzerTest)}>Reset Test</button>
        <button className="warn-btn" disabled={dis || !active} onClick={() => run(stopBuzzerTest)}>Finish Test</button>
      </div>
      {active && <div className="test-grid">{TEAMS.map(t => <ConfirmCard key={t} s={s} team={t} snap={snap} />)}</div>}
      {active && <p className="hint">Normal game controls below are paused until you finish the test.</p>}
      {(err || error) && <p className="err" role="alert">⚠ {err ?? error}</p>}
    </section>
  );
}

/** Phone: replaces the normal buzzer while test mode is active. Success only after Firebase confirms. */
export function PhoneTestBuzzer({ sid, s, uid, team, snap, conn }: { sid: string; s: UiSession; uid: string; team: TeamId; snap: BuzzerTestSnapshot; conn: Conn }) {
  const [sending, setSending] = useState(false), [msg, setMsg] = useState<string | null>(null);
  const lock = useRef(false);
  useEffect(() => { setMsg(null); setSending(false); lock.current = false; }, [snap.epoch]);
  const done = snap.confirmed[team];
  const offline = conn !== 'live';
  const status = sending ? 'SENDING…' : done ? (done.playerUid === uid ? 'CONFIRMED' : 'ALREADY TESTED') : offline ? 'RECONNECTING…' : 'READY';
  const press = async () => {
    if (lock.current || done || offline || !snap.epoch) return;
    lock.current = true; setSending(true); setMsg(null);
    try { const r = await testBuzz(sid, snap.epoch, team); navigator.vibrate?.(r.status === 'confirmed' ? 150 : 40); }
    catch (e) { setMsg(friendlyError(e)); }
    finally { lock.current = false; setSending(false); }
  };
  return (
    <main className="phone buzzer-screen">
      <div className="phone-top"><span className={`team-tag team-${team}`}>{s.match.teams[team].name} · {nameOf(s, uid)}</span></div>
      <p className="phone-q">BUZZER TEST — no points</p>
      <div className="buzzer-wrap">
        <button className={`buzzer test-${done ? 'done' : sending ? 'pending' : 'ready'} team-${team}`} disabled={!!done || sending || offline} onClick={press} aria-live="polite">
          TEST BUZZER<small>{status}</small>
        </button>
      </div>
      {done && done.playerUid !== uid && <p className="hint">{nameOf(s, done.playerUid)} already tested for your team.</p>}
      {msg && <p className="err" role="alert">{msg} Tap to retry.</p>}
    </main>
  );
}

/** TV lobby overlay. Confirmation shows even when sound is off. */
export function TvTestOverlay({ s, snap, error }: { s: UiSession; snap: BuzzerTestSnapshot | null; error: string | null }) {
  const a = useAudioState();
  if (!snap?.active) return null;
  return (
    <div className="test-overlay" role="region" aria-label="Buzzer test mode">
      <div className="test-banner">BUZZER TEST MODE</div>
      <div className="test-grid">{TEAMS.map(t => <ConfirmCard key={t} s={s} team={t} snap={snap} big />)}</div>
      {a.status !== 'enabled' && <button className="btn gold" onClick={() => void tvAudio().enable()}>🔊 Enable Sound to hear the buzzers</button>}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
