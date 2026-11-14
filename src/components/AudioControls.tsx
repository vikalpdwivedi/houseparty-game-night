import { tvAudio } from '../audio/engine';
import { useAudioState } from '../audio/useTvAudio';

export function AudioControls() {
  const a = useAudioState(), e = tvAudio();
  const on = a.status === 'enabled';
  return (
    <div className="audio-controls" role="group" aria-label="TV sound controls">
      {!on ? (
        <button className="btn gold" onClick={() => void e.enable()} disabled={a.status === 'enabling'}>🔊 {a.status === 'enabling' ? 'Starting…' : 'Enable Sound'}</button>
      ) : (<>
        <button className="btn" aria-pressed={a.muted} onClick={() => e.setMuted(!a.muted)}>{a.muted ? '🔇 Unmute' : '🔈 Mute'}</button>
        <label className="vol">Volume
          <input type="range" min={0} max={100} value={Math.round(a.volume * 100)} aria-valuetext={`${Math.round(a.volume * 100)} percent`} onChange={ev => e.setVolume(Number(ev.target.value) / 100)} />
        </label>
        <button className="btn" onClick={() => e.play('correctAward')} disabled={a.muted}>▶ Preview</button>
      </>)}
      <span className={`audio-status ${a.status}`} role="status" aria-live="polite">
        {a.status === 'disabled' && 'Sound off — click Enable Sound'}
        {a.status === 'error' && (a.error ?? 'Audio error')}
        {on && a.muted && 'Muted'}
      </span>
    </div>
  );
}
