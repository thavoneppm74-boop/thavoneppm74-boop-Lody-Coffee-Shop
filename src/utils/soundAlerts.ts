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
  volume: 0.8,
};

let sharedAudioCtx: AudioContext | null = null;
const listeners = new Set<(prefs: SoundAlertPrefs) => void>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx();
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
  return Boolean(sharedAudioCtx && sharedAudioCtx.state === 'running');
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
  return ctx.state === 'running';
}

export function attachAutoAudioUnlock(onUnlocked?: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    void unlockAudioContext().then((ready) => {
      if (ready) onUnlocked?.();
    });
  };
  window.addEventListener('pointerdown', handler, { passive: true });
  window.addEventListener('keydown', handler, { passive: true });
  return () => {
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
  };
}

async function playToneSequence(
  notes: Array<{ freq: number; start: number; dur: number; type?: OscillatorType }>,
  volume = 0.8
): Promise<boolean> {
  const ready = await unlockAudioContext();
  const ctx = getAudioContext();
  if (!ready || !ctx) return false;

  const gainLevel = Math.max(0.05, Math.min(1, volume)) * 0.25;
  const now = ctx.currentTime;

  try {
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type || 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(gainLevel, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}

export function playNewOrderChime(volume = 0.8): Promise<boolean> {
  return playToneSequence(
    [
      { freq: 587.33, start: 0, dur: 0.14, type: 'triangle' },
      { freq: 880, start: 0.13, dur: 0.22, type: 'triangle' },
    ],
    volume
  );
}

export function playOnlineOrderChime(volume = 0.8): Promise<boolean> {
  return playToneSequence(
    [
      { freq: 659.25, start: 0, dur: 0.14, type: 'sine' },
      { freq: 880, start: 0.14, dur: 0.14, type: 'sine' },
      { freq: 1046.5, start: 0.28, dur: 0.28, type: 'sine' },
    ],
    volume
  );
}

export function playReadyToServeChime(volume = 0.8): Promise<boolean> {
  return playToneSequence(
    [
      { freq: 783.99, start: 0, dur: 0.15, type: 'sine' },
      { freq: 1046.5, start: 0.16, dur: 0.24, type: 'sine' },
    ],
    volume
  );
}

export function playReservationChime(volume = 0.8): Promise<boolean> {
  return playToneSequence(
    [
      { freq: 523.25, start: 0, dur: 0.15, type: 'triangle' },
      { freq: 659.25, start: 0.15, dur: 0.15, type: 'triangle' },
      { freq: 783.99, start: 0.3, dur: 0.26, type: 'triangle' },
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
