export interface SoundAlertPrefs {
  masterEnabled: boolean;
  newOrderEnabled: boolean;
  reservationEnabled: boolean;
  readyToServeEnabled: boolean;
  volume: number;
}

const PREFS_KEY = 'sabaidee_sound_alert_prefs';
const LOCAL_PING_KEY_ONLINE = 'sabaidee_local_ping_online';
const LOCAL_PING_KEY_RES = 'sabaidee_local_ping_res';

const DEFAULT_PREFS: SoundAlertPrefs = {
  masterEnabled: true,
  newOrderEnabled: true,
  reservationEnabled: true,
  readyToServeEnabled: true,
  volume: 0.9,
};

interface ToneNote {
  freq: number;
  start: number;
  dur: number;
  type?: OscillatorType;
}

let sharedAudioCtx: AudioContext | null = null;
let sharedCompressor: DynamicsCompressorNode | null = null;
let audioUnlockedByGesture = false;
const listeners = new Set<(prefs: SoundAlertPrefs) => void>();
const wavUrlCache = new Map<string, string>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx();
      sharedCompressor = sharedAudioCtx.createDynamicsCompressor();
      sharedCompressor.threshold.setValueAtTime(-12, sharedAudioCtx.currentTime);
      sharedCompressor.knee.setValueAtTime(18, sharedAudioCtx.currentTime);
      sharedCompressor.ratio.setValueAtTime(6, sharedAudioCtx.currentTime);
      sharedCompressor.attack.setValueAtTime(0.003, sharedAudioCtx.currentTime);
      sharedCompressor.release.setValueAtTime(0.15, sharedAudioCtx.currentTime);
      sharedCompressor.connect(sharedAudioCtx.destination);
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function loadSoundPrefs(): SoundAlertPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<SoundAlertPrefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveSoundPrefs(prefs: SoundAlertPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  listeners.forEach((cb) => cb(prefs));
}

export function subscribeSoundPrefs(cb: (prefs: SoundAlertPrefs) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function isAudioReady(): boolean {
  return Boolean(
    (sharedAudioCtx && sharedAudioCtx.state === 'running') || audioUnlockedByGesture
  );
}

// Synthesize an in-memory WAV Blob URL for reliable HTML5 <audio> playback fallback
function buildWavDataUrl(notes: ToneNote[]): string {
  const cacheKey = JSON.stringify(notes);
  const existing = wavUrlCache.get(cacheKey);
  if (existing) return existing;

  const sampleRate = 22050;
  const maxEnd = notes.reduce((m, n) => Math.max(m, n.start + n.dur), 0.2) + 0.06;
  const numSamples = Math.max(1, Math.ceil(maxEnd * sampleRate));
  const samples = new Float32Array(numSamples);

  for (const n of notes) {
    const startIdx = Math.max(0, Math.floor(n.start * sampleRate));
    const endIdx = Math.min(numSamples, Math.floor((n.start + n.dur) * sampleRate));
    const total = Math.max(1, endIdx - startIdx);
    const attackSamples = Math.min(total, Math.floor(0.015 * sampleRate));

    for (let i = startIdx; i < endIdx; i++) {
      const localIdx = i - startIdx;
      const t = localIdx / sampleRate;
      const envAttack = localIdx < attackSamples ? localIdx / Math.max(1, attackSamples) : 1;
      const envDecay = Math.pow(1 - localIdx / total, 1.35);
      const env = envAttack * envDecay;
      const fundamental = Math.sin(2 * Math.PI * n.freq * t);
      const harmonic = Math.sin(2 * Math.PI * n.freq * 2 * t) * 0.35;
      samples[i] += (fundamental + harmonic) * 0.55 * env;
    }
  }

  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  wavUrlCache.set(cacheKey, url);
  return url;
}

async function playWavFallback(notes: ToneNote[], volume: number): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  try {
    const url = buildWavDataUrl(notes);
    const el = new Audio(url);
    el.volume = Math.max(0.15, Math.min(1, volume));
    await el.play();
    audioUnlockedByGesture = true;
    return true;
  } catch {
    return false;
  }
}

export async function unlockAudioContext(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  if (ctx.state === 'running') {
    audioUnlockedByGesture = true;
    return true;
  }
  return false;
}

export function attachAutoAudioUnlock(onUnlocked?: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    void unlockAudioContext().then((ready) => {
      if (ready) onUnlocked?.();
    });
  };
  window.addEventListener('pointerdown', handler, { passive: true, capture: true });
  window.addEventListener('touchstart', handler, { passive: true, capture: true });
  window.addEventListener('click', handler, { passive: true, capture: true });
  window.addEventListener('keydown', handler, { passive: true, capture: true });
  return () => {
    window.removeEventListener('pointerdown', handler, true);
    window.removeEventListener('touchstart', handler, true);
    window.removeEventListener('click', handler, true);
    window.removeEventListener('keydown', handler, true);
  };
}

async function playToneSequence(notes: ToneNote[], volume = 0.9): Promise<boolean> {
  const ready = await unlockAudioContext();
  const ctx = getAudioContext();
  if (!ready || !ctx) {
    return playWavFallback(notes, volume);
  }

  const gainLevel = Math.max(0.15, Math.min(1, volume)) * 0.65;
  const now = ctx.currentTime;
  const dest = sharedCompressor || ctx.destination;

  try {
    for (const n of notes) {
      const oscMain = ctx.createOscillator();
      const oscOvertone = ctx.createOscillator();
      const gainMain = ctx.createGain();
      const gainOver = ctx.createGain();

      oscMain.type = n.type || 'triangle';
      oscMain.frequency.setValueAtTime(n.freq, now + n.start);

      oscOvertone.type = 'sine';
      oscOvertone.frequency.setValueAtTime(n.freq * 2, now + n.start);

      gainMain.gain.setValueAtTime(0.0001, now + n.start);
      gainMain.gain.exponentialRampToValueAtTime(gainLevel, now + n.start + 0.015);
      gainMain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

      gainOver.gain.setValueAtTime(0.0001, now + n.start);
      gainOver.gain.exponentialRampToValueAtTime(gainLevel * 0.35, now + n.start + 0.015);
      gainOver.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur * 0.75);

      oscMain.connect(gainMain);
      oscOvertone.connect(gainOver);
      gainMain.connect(dest);
      gainOver.connect(dest);

      oscMain.start(now + n.start);
      oscOvertone.start(now + n.start);
      oscMain.stop(now + n.start + n.dur + 0.03);
      oscOvertone.stop(now + n.start + n.dur + 0.03);
    }
    audioUnlockedByGesture = true;
    return true;
  } catch {
    return playWavFallback(notes, volume);
  }
}

export function playNewOrderChime(volume = 0.9): Promise<boolean> {
  return playToneSequence(
    [
      { freq: 659.25, start: 0, dur: 0.16, type: 'triangle' },
      { freq: 987.77, start: 0.14, dur: 0.24, type: 'triangle' },
      { freq: 659.25, start: 0.44, dur: 0.16, type: 'triangle' },
      { freq: 987.77, start: 0.58, dur: 0.28, type: 'triangle' },
    ],
    volume
  );
}

export function playOnlineOrderChime(volume = 0.9): Promise<boolean> {
  return playToneSequence(
    [
      { freq: 659.25, start: 0, dur: 0.15, type: 'sine' },
      { freq: 880, start: 0.14, dur: 0.15, type: 'sine' },
      { freq: 1174.66, start: 0.28, dur: 0.26, type: 'sine' },
      { freq: 1174.66, start: 0.58, dur: 0.28, type: 'sine' },
    ],
    volume
  );
}

export function playReadyToServeChime(volume = 0.9): Promise<boolean> {
  return playToneSequence(
    [
      { freq: 783.99, start: 0, dur: 0.16, type: 'sine' },
      { freq: 1046.5, start: 0.16, dur: 0.26, type: 'sine' },
      { freq: 1318.51, start: 0.42, dur: 0.28, type: 'sine' },
    ],
    volume
  );
}

export function playReservationChime(volume = 0.9): Promise<boolean> {
  return playToneSequence(
    [
      { freq: 523.25, start: 0, dur: 0.16, type: 'triangle' },
      { freq: 659.25, start: 0.15, dur: 0.16, type: 'triangle' },
      { freq: 783.99, start: 0.3, dur: 0.26, type: 'triangle' },
      { freq: 1046.5, start: 0.56, dur: 0.28, type: 'triangle' },
    ],
    volume
  );
}

interface LocalPing {
  id: string;
  playedAtMs: number;
  playedSound: boolean;
}

function recordPing(key: string, ping: LocalPing): void {
  try {
    const raw = localStorage.getItem(key);
    const list: LocalPing[] = raw ? JSON.parse(raw) : [];
    const cutoff = Date.now() - 120000;
    const filtered = list.filter((p) => p.playedAtMs > cutoff && p.id !== ping.id);
    filtered.push(ping);
    localStorage.setItem(key, JSON.stringify(filtered));
  } catch {
    // ignore
  }
}

function wasPingRecent(key: string, id: string, withinMs = 15000): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const list: LocalPing[] = JSON.parse(raw);
    const now = Date.now();
    return list.some((p) => p.id === id && p.playedSound && now - p.playedAtMs <= withinMs);
  } catch {
    return false;
  }
}

export function recordLocalOnlineOrderPing(ping: LocalPing): void {
  recordPing(LOCAL_PING_KEY_ONLINE, ping);
}

export function wasOnlineOrderRecentlyPlayedLocally(id: string, withinMs = 15000): boolean {
  return wasPingRecent(LOCAL_PING_KEY_ONLINE, id, withinMs);
}

export function recordLocalReservationPing(ping: LocalPing): void {
  recordPing(LOCAL_PING_KEY_RES, ping);
}

export function wasReservationRecentlyPlayedLocally(id: string, withinMs = 15000): boolean {
  return wasPingRecent(LOCAL_PING_KEY_RES, id, withinMs);
}
