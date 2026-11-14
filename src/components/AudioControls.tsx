import { tvAudio } from '../audio/engine';
import { useAudioState } from '../audio/useTvAudio';

const Speaker = ({ waves, slash }: { waves: boolean; slash: boolean }) => (
  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor" />
    {waves && !slash && <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></>}
    {slash && <path d="M3 3l18 18" stroke="#ff6b6b" strokeWidth="2.6" />}
  </svg>
);

const Note = ({ slash }: { slash: boolean }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" fill="currentColor" /><circle cx="17" cy="16" r="3" fill="currentColor" />
    {slash && <path d="M3 3l18 18" stroke="#ff6b6b" strokeWidth="2.6" />}
  </svg>
);

/** Compact TV sound control: speaker icon, slashed when off/muted. Click enables, then toggles mute; hover/focus reveals volume. */
export function AudioControls() {
  const a = useAudioState(), e = tvAudio();
  const on = a.status === 'enabled', silent = !on || a.muted;
  const label = a.status === 'enabling' ? 'Starting sound…' : !on ? 'Enable sound' : a.muted ? 'Unmute' : 'Mute';
  return (
    <div className={`audio-controls ${on ? 'on' : 'off'} ${a.status === 'error' ? 'error' : ''}`} role="group" aria-label="TV sound controls">
      {on && <input className="vol" type="range" min={0} max={100} value={Math.round(a.volume * 100)} aria-label="Volume"
        aria-valuetext={`${Math.round(a.volume * 100)} percent`} onChange={ev => e.setVolume(Number(ev.target.value) / 100)} />}
      <button className={`sound-btn ${!on ? 'attn' : ''}`} aria-label={label} title={a.status === 'error' ? (a.error ?? 'Audio error') : label} aria-pressed={on && !a.muted}
        disabled={a.status === 'enabling'} onClick={() => (on ? e.setMuted(!a.muted) : void e.enable())}>
        <Speaker waves={on} slash={silent} />
      </button>
      {on && <button className="sound-btn music-btn" aria-label={a.music ? 'Turn background music off' : 'Turn background music on'} title={a.music ? 'Background music: on' : 'Background music: off'} aria-pressed={a.music} onClick={() => e.setMusic(!a.music)}><Note slash={!a.music} /></button>}
      <span className="sr-only" role="status" aria-live="polite">{a.status === 'error' ? (a.error ?? 'Audio error') : on ? (a.muted ? 'Muted' : 'Sound on') : 'Sound off'}</span>
    </div>
  );
}
