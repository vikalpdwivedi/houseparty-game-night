/** Standalone synthesized Web Audio engine for the TV. No samples, no network. Never throws into gameplay. */
import type { CueName } from './eventDetector';

export type AudioStatus = 'disabled' | 'enabling' | 'enabled' | 'error';
export interface AudioState { status: AudioStatus; muted: boolean; volume: number; music: boolean; error: string | null }

interface Note { t: number; d: number; f: number; f2?: number; type: OscillatorType; g: number }
interface CueDef { priority: number; notes: Note[] }

const n = (t: number, d: number, f: number, type: OscillatorType, g: number, f2?: number): Note => ({ t, d, f, f2, type, g });
const CUE_DEFS: Record<Exclude<CueName, 'correctAward'>, CueDef> = {
  // Team A: bright rising two-tone electronic buzz
  teamA: { priority: 6, notes: [n(0, .13, 660, 'sawtooth', .5, 740), n(.14, .22, 990, 'sawtooth', .5, 1180), n(.14, .22, 1485, 'square', .15)] },
  // Team B: lower, descending double pulse, softer timbre
  teamB: { priority: 6, notes: [n(0, .12, 440, 'square', .4, 400), n(.0, .12, 220, 'triangle', .5), n(.17, .2, 330, 'square', .4, 250), n(.17, .2, 165, 'triangle', .5)] },
  correct: { priority: 4, notes: [n(0, .14, 523, 'triangle', .5), n(.1, .14, 659, 'triangle', .5), n(.2, .14, 784, 'triangle', .5), n(.3, .4, 1047, 'sine', .55), n(.3, .4, 2093, 'sine', .12)] },
  incorrect: { priority: 4, notes: [n(0, .18, 370, 'sawtooth', .35, 300), n(.17, .18, 277, 'sawtooth', .35, 220), n(.34, .35, 196, 'sawtooth', .35, 110)] },
  award: { priority: 2, notes: [n(0, .07, 1319, 'square', .22), n(.07, .3, 1760, 'square', .22), n(.07, .3, 2637, 'sine', .15), n(.18, .25, 2349, 'sine', .12)] },
  comeback: { priority: 5, notes: [n(0, .6, 150, 'sawtooth', .35, 600), n(.5, .12, 784, 'square', .3), n(.62, .12, 988, 'square', .3), n(.74, .12, 1175, 'square', .3), n(.86, .5, 1568, 'sawtooth', .35), n(.86, .5, 784, 'triangle', .4)] },
  roundIntro: { priority: 3, notes: [n(0, .16, 392, 'square', .3), n(.18, .16, 523, 'square', .3), n(.36, .16, 659, 'square', .3), n(.54, .6, 784, 'sawtooth', .35), n(.54, .6, 392, 'triangle', .4)] },
  victory: { priority: 7, notes: [n(0, .2, 523, 'square', .3), n(.22, .2, 523, 'square', .3), n(.44, .2, 523, 'square', .3), n(.66, .4, 659, 'square', .3), n(1.1, .2, 587, 'square', .3), n(1.32, 1.0, 784, 'sawtooth', .35), n(1.32, 1.0, 392, 'triangle', .45), n(1.32, 1.0, 988, 'sine', .25)] },
};
/** Real recorded buzzers (Mixkit, see public/assets/audio/CREDITS.md). Synth cues remain the fallback if a sample fails to load. */
const BUZZ_SAMPLES: Partial<Record<CueName, { url: string; max: number }>> = {
  teamA: { url: '/assets/audio/buzzer-a.mp3', max: 1.6 }, // high bell (~2.8 kHz); Team B is a deep honk (~300 Hz) so the two are instantly distinguishable
  teamB: { url: '/assets/audio/buzzer-b-deep.mp3', max: 1.4 },
};
const MUSIC_TRACKS = ['upbeat-jazz', 'pop', 'one-more-dance', 'take-this-higher'].map(n => `/assets/audio/music/${n}.mp3`);
const MUSIC_LEVEL = 0.25; // background music loudness relative to the master volume slider
const DUCK_TO = 0.2; // music dips to this fraction while a cue plays
const AWARD_OFFSET = 0.55;
const MAX_VOICES = 3;
const PEAK = 0.7; // master ceiling; compressor catches the rest

function cueNotes(cue: CueName): { priority: number; notes: Note[]; length: number } {
  const defs = cue === 'correctAward'
    ? { priority: CUE_DEFS.correct.priority, notes: [...CUE_DEFS.correct.notes, ...CUE_DEFS.award.notes.map(x => ({ ...x, t: x.t + AWARD_OFFSET }))] }
    : CUE_DEFS[cue];
  return { ...defs, length: Math.max(...defs.notes.map(x => x.t + x.d)) };
}

export const clampVolume = (v: number, fallback = 0.7) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

export interface EngineDeps {
  createContext?: () => AudioContext;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}
const PREF_KEY = 'tv-audio-prefs';

interface Voice { priority: number; bus: GainNode; timer: ReturnType<typeof setTimeout>; stop(): void }

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices = new Set<Voice>();
  private listeners = new Set<() => void>();
  private state: AudioState = { status: 'disabled', muted: false, volume: 0.7, music: true, error: null };
  private buffers = new Map<CueName, AudioBuffer>();
  private musicEl: HTMLAudioElement | null = null;
  private musicIdx = 0;
  private duck = 1;
  private duckTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly createContext: () => AudioContext;
  private readonly storage?: EngineDeps['storage'];

  constructor(deps: EngineDeps = {}) {
    this.createContext = deps.createContext ?? (() => new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)());
    this.storage = deps.storage ?? (() => { try { return window.localStorage; } catch { return undefined; } })();
    try {
      const p = JSON.parse(this.storage?.getItem(PREF_KEY) ?? '{}');
      this.state = { ...this.state, volume: clampVolume(p.volume, 0.7), muted: p.muted === true, music: p.music !== false };
    } catch { /* defaults */ }
  }

  getState = () => this.state;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  private set(p: Partial<AudioState>) { this.state = { ...this.state, ...p }; for (const l of this.listeners) l(); }

  /** Must be called from a genuine user gesture. Reports enabled only once the context is really running. */
  async enable(): Promise<boolean> {
    this.set({ status: 'enabling', error: null });
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = this.createContext();
        this.master = null;
        this.ctx.onstatechange = () => {
          if (this.ctx && this.ctx.state !== 'running' && this.state.status === 'enabled') {
            this.stopAll(); this.set({ status: 'error', error: 'Sound was suspended by the browser. Tap Enable Sound again.' });
          }
        };
      }
      if (this.ctx.state !== 'running') await this.ctx.resume();
      if ((this.ctx.state as AudioContextState) !== 'running') throw new Error('Browser kept audio blocked. Click again, or check the tab is not muted.');
      this.buildGraph();
      this.set({ status: 'enabled', error: null });
      void this.loadSamples();
      this.syncMusic();
      return true;
    } catch (e) {
      this.set({ status: 'error', error: (e as Error)?.message || 'Audio could not start.' });
      return false;
    }
  }

  private buildGraph() {
    if (!this.ctx || this.master) { this.applyGain(); return; }
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.15;
    this.master = this.ctx.createGain();
    this.master.connect(comp); comp.connect(this.ctx.destination);
    this.applyGain();
  }
  private applyGain() { if (this.master) this.master.gain.value = this.state.muted ? 0 : this.state.volume * PEAK; }
  private save() { try { this.storage?.setItem(PREF_KEY, JSON.stringify({ volume: this.state.volume, muted: this.state.muted, music: this.state.music })); } catch { /* ignore */ } }

  setVolume(v: number) { this.set({ volume: clampVolume(v, this.state.volume) }); this.applyGain(); this.syncMusic(); this.save(); }
  setMuted(m: boolean) { this.set({ muted: m }); if (m) this.stopAll(); this.applyGain(); this.syncMusic(); this.save(); }
  setMusic(on: boolean) { this.set({ music: on }); this.syncMusic(); this.save(); }

  private async loadSamples() {
    const ctx = this.ctx;
    if (!ctx || typeof ctx.decodeAudioData !== 'function' || typeof fetch === 'undefined') return;
    for (const [cue, def] of Object.entries(BUZZ_SAMPLES) as [CueName, { url: string; max: number }][]) {
      try {
        const res = await fetch(def.url); if (!res.ok) continue;
        this.buffers.set(cue, await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch { /* fall back to the synthesized cue */ }
    }
  }

  /** Background music: an <audio> element playlist kept outside the cue graph so cues never pump it. Needs the enable gesture to autoplay. */
  private syncMusic() {
    if (typeof Audio === 'undefined') return;
    const want = this.state.status === 'enabled' && this.state.music && !this.state.muted;
    if (!want) { this.musicEl?.pause(); return; }
    if (!this.musicEl) {
      const el = new Audio(MUSIC_TRACKS[this.musicIdx]);
      el.preload = 'auto';
      el.addEventListener('ended', () => { this.musicIdx = (this.musicIdx + 1) % MUSIC_TRACKS.length; el.src = MUSIC_TRACKS[this.musicIdx]; void el.play().catch(() => undefined); });
      this.musicEl = el;
    }
    this.musicEl.volume = clampVolume(this.state.volume * MUSIC_LEVEL * this.duck, 0);
    if (this.musicEl.paused) void this.musicEl.play().catch(() => undefined);
  }
  private duckMusic(seconds: number) {
    this.duck = DUCK_TO; this.syncMusic();
    clearTimeout(this.duckTimer);
    this.duckTimer = setTimeout(() => { this.duck = 1; this.syncMusic(); }, (seconds + 0.4) * 1000);
  }

  private playSample(cue: CueName, buf: AudioBuffer, max: number) {
    const ctx = this.ctx!, t0 = ctx.currentTime + 0.01, dur = Math.min(buf.duration, max);
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.setValueAtTime(1, t0); g.gain.setValueAtTime(1, t0 + Math.max(0, dur - 0.25)); g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    src.connect(g); g.connect(this.master!);
    src.start(t0); src.stop(t0 + dur + 0.02);
    const voice: Voice = {
      priority: cueNotes(cue).priority, bus: g, timer: setTimeout(() => { this.voices.delete(voice); try { src.disconnect(); g.disconnect(); } catch { /* already */ } }, (dur + 0.3) * 1000),
      stop: () => { try { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.01); src.stop(ctx.currentTime + 0.05); } catch { /* ignore */ } this.voices.delete(voice); clearTimeout(voice.timer); },
    };
    this.voices.add(voice);
    this.duckMusic(dur);
  }

  /** Fire-and-forget. Returns false (and queues nothing) when disabled, muted or errored. */
  play(cue: CueName): boolean {
    const { status, muted } = this.state;
    if (status !== 'enabled' || muted || !this.ctx || !this.master || this.ctx.state !== 'running') return false;
    try {
      const def = cueNotes(cue);
      if (this.voices.size >= MAX_VOICES) {
        const weakest = [...this.voices].sort((a, b) => a.priority - b.priority)[0];
        if (weakest.priority >= def.priority) return false;
        weakest.stop();
      }
      const sample = this.buffers.get(cue), sampleDef = BUZZ_SAMPLES[cue];
      if (sample && sampleDef) this.playSample(cue, sample, sampleDef.max); else { this.start(def); this.duckMusic(def.length); }
      return true;
    } catch (e) {
      this.set({ status: 'error', error: (e as Error)?.message || 'Audio playback failed.' });
      return false;
    }
  }

  private start(def: { priority: number; notes: Note[]; length: number }) {
    const ctx = this.ctx!, t0 = ctx.currentTime + 0.02;
    const bus = ctx.createGain(); bus.gain.value = 0.6; bus.connect(this.master!);
    const nodes: AudioNode[] = [bus];
    for (const x of def.notes) {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = x.type;
      osc.frequency.setValueAtTime(x.f, t0 + x.t);
      if (x.f2) osc.frequency.linearRampToValueAtTime(x.f2, t0 + x.t + x.d);
      g.gain.setValueAtTime(0.0001, t0 + x.t);
      g.gain.linearRampToValueAtTime(x.g, t0 + x.t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + x.t + x.d);
      osc.connect(g); g.connect(bus);
      osc.start(t0 + x.t); osc.stop(t0 + x.t + x.d + 0.03);
      nodes.push(osc, g);
    }
    const cleanup = () => { clearTimeout(voice.timer); this.voices.delete(voice); for (const nd of nodes) { try { nd.disconnect(); } catch { /* already */ } } };
    const voice: Voice = {
      priority: def.priority, bus, timer: setTimeout(cleanup, (def.length + 0.3) * 1000),
      stop: () => { try { bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(0, ctx.currentTime, 0.01); } catch { /* ignore */ } setTimeout(cleanup, 60); this.voices.delete(voice); },
    };
    this.voices.add(voice);
  }

  private stopAll() { for (const v of [...this.voices]) v.stop(); }

  dispose() { this.stopAll(); this.musicEl?.pause(); this.musicEl = null; clearTimeout(this.duckTimer); try { void this.ctx?.close(); } catch { /* ignore */ } this.ctx = null; this.master = null; this.set({ status: 'disabled' }); }
}

let shared: AudioEngine | null = null;
export const tvAudio = () => (shared ??= new AudioEngine());
