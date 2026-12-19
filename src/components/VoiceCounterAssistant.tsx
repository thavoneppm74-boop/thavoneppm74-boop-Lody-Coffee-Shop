import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Moon,
  Send,
  Settings2,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { VoiceAssistantConfig } from '../types/cafe';
import {
  buildFreeConversationalFallback,
  containsWakeOrOrderKeywords,
  isRestrictedSecurityIntent,
  tryParseLocalVoiceCommand,
} from '../utils/localVoiceParser';
import {
  buildLiveVoiceContextSnapshot,
  executeVoiceToolCall,
} from '../utils/voiceActionBus';

type AssistantMode = 'off' | 'listening' | 'speaking' | 'sleep' | 'cooldown';
type MicDistance = 'close' | 'medium' | 'far';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  blocked?: boolean;
  actionBadge?: string;
  ts: number;
}

interface VoiceAssistantContextValue {
  prefs: VoiceAssistantConfig;
  mode: AssistantMode;
  expanded: boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  cooldownSec: number;
  liveReady: boolean;
  isTranscribing: boolean;
  micLevel: number;
  micError: { code: string; message: string; blockedByPolicy: boolean } | null;
  startListening: () => Promise<void>;
  stopListening: () => void;
  wakeFromSleep: (seedText?: string) => void;
}

const VoiceAssistantContext = createContext<VoiceAssistantContextValue | null>(null);

const LOCAL_PREF_KEY = 'lody_voice_assistant_prefs_v1';
const SAMPLE_RATE_IN = 16000;
const SAMPLE_RATE_OUT = 24000;
const PREROLL_SECONDS = 1.2;
const PREROLL_SAMPLES = Math.round(SAMPLE_RATE_IN * PREROLL_SECONDS); // 19200 samples
const MAX_UTTERANCE_SAMPLES = SAMPLE_RATE_IN * 12; // 12 seconds max per HTTP WAV upload
const SILENCE_SLEEP_MS = 35_000;
const CHECKIN_GRACE_MS = 12_000;
const VAD_END_SILENCE_MS = 850;
const MIN_SPEECH_SAMPLES = Math.round(SAMPLE_RATE_IN * 0.28); // >= 280ms speech to transcribe

const VOICE_OPTIONS: Array<{
  id: VoiceAssistantConfig['voiceName'];
  gender: 'female' | 'male';
  labelLo: string;
}> = [
  { id: 'Zephyr', gender: 'female', labelLo: 'ສຽງຍິງ (ອ່ອນຫວານ · Zephyr)' },
  { id: 'Kore', gender: 'female', labelLo: 'ສຽງຍິງ (ຊັດເຈນ · Kore)' },
  { id: 'Puck', gender: 'male', labelLo: 'ສຽງຊາຍ (ກະຕືລືລົ້ນ · Puck)' },
  { id: 'Charon', gender: 'male', labelLo: 'ສຽງຊາຍ (ສຸຂຸມ · Charon)' },
  { id: 'Fenrir', gender: 'male', labelLo: 'ສຽງຊາຍ (ໜັກແໜ້ນ · Fenrir)' },
];

const MIC_DISTANCE_PRESETS: Record<
  MicDistance,
  { labelLo: string; gain: number; vadMultiplier: number; minRms: number }
> = {
  close: { labelLo: 'ໃກ້', gain: 1.15, vadMultiplier: 2.3, minRms: 0.012 },
  medium: { labelLo: 'ກາງ', gain: 1.9, vadMultiplier: 1.95, minRms: 0.009 },
  far: { labelLo: 'ໄກ', gain: 2.8, vadMultiplier: 1.65, minRms: 0.007 },
};

function loadStoredPrefs(settingsVoice?: VoiceAssistantConfig): VoiceAssistantConfig {
  try {
    const raw = localStorage.getItem(LOCAL_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        assistantName: settingsVoice?.assistantName || parsed.assistantName || 'ເຄົາເຕີ້',
        voiceGender: settingsVoice?.voiceGender || parsed.voiceGender || 'female',
        voiceName: settingsVoice?.voiceName || parsed.voiceName || 'Zephyr',
        micDistance: settingsVoice?.micDistance || parsed.micDistance || 'medium',
        quotaSaverMode:
          settingsVoice?.quotaSaverMode !== undefined
            ? settingsVoice.quotaSaverMode
            : Boolean(parsed.quotaSaverMode),
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    assistantName: settingsVoice?.assistantName || 'ເຄົາເຕີ້',
    voiceGender: settingsVoice?.voiceGender || 'female',
    voiceName: settingsVoice?.voiceName || 'Zephyr',
    micDistance: settingsVoice?.micDistance || 'medium',
    quotaSaverMode: settingsVoice?.quotaSaverMode ?? false,
  };
}

/**
 * Downsample Float32 audio from native hardware rate (e.g. 44.1kHz / 48kHz) to 16kHz Float32
 * using linear interpolation so hardware rate mismatches never crash AudioContext.
 */
function resampleFloat32To16k(input: Float32Array, sourceRate: number): Float32Array {
  if (!sourceRate || sourceRate === SAMPLE_RATE_IN) {
    return input;
  }
  const ratio = sourceRate / SAMPLE_RATE_IN;
  const newLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

function float32ToInt16(float32: Float32Array): Int16Array {
  const out = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function int16ToBase64(pcm: Int16Array): string {
  return uint8ToBase64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}

function encodeInt16ToWavBase64(pcm: Int16Array, sampleRate = SAMPLE_RATE_IN): string {
  const dataBytes = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM linear
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byteRate
  view.setUint16(32, 2, true); // blockAlign
  view.setUint16(34, 16, true); // bitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  const target = new Int16Array(buffer, 44);
  target.set(pcm);

  return uint8ToBase64(new Uint8Array(buffer));
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function concatInt16Chunks(chunks: Int16Array[]): Int16Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Int16Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Fallback phonetic adapter used ONLY when Gemini TTS is unavailable AND the user's
 * laptop OS lacks a Lao (lo-LA) SpeechSynthesis voice, enabling Thai/system TTS voices
 * (built into Windows/Edge/Chrome) to speak Lao responses aloud instead of staying silent.
 */
function laoToThaiPhonetic(input: string): string {
  const preNormalized = input
    .replace(/ໜ/g, 'หน')
    .replace(/ໝ/g, 'หม')
    .replace(/ຫຼ/g, 'หล')
    .replace(/ົວ/g, 'ัว')
    .replace(/ເ(\S)ົາ/g, 'เ$1า')
    .replace(/ເ(\S)ີ/g, 'เ$1อ');

  const map: Record<string, string> = {
    '\u0E81': 'ก',
    '\u0E82': 'ข',
    '\u0E84': 'ค',
    '\u0E87': 'ง',
    '\u0E88': 'จ',
    '\u0EAA': 'ส',
    '\u0E8A': 'ซ',
    '\u0E8D': 'ย',
    '\u0E94': 'ด',
    '\u0E95': 'ต',
    '\u0E96': 'ถ',
    '\u0E97': 'ท',
    '\u0E99': 'น',
    '\u0E9A': 'บ',
    '\u0E9B': 'ป',
    '\u0E9C': 'ผ',
    '\u0E9D': 'ฝ',
    '\u0E9E': 'พ',
    '\u0E9F': 'ฟ',
    '\u0EA1': 'ม',
    '\u0EA2': 'ย',
    '\u0EA3': 'ร',
    '\u0EA5': 'ล',
    '\u0EA7': 'ว',
    '\u0EAB': 'ห',
    '\u0EAD': 'อ',
    '\u0EAE': 'ฮ',
    '\u0EB0': 'ะ',
    '\u0EB1': 'ั',
    '\u0EB2': 'า',
    '\u0EB3': 'ำ',
    '\u0EB4': 'ิ',
    '\u0EB5': 'ี',
    '\u0EB6': 'ึ',
    '\u0EB7': 'ื',
    '\u0EB8': 'ุ',
    '\u0EB9': 'ู',
    '\u0EBB': '',
    '\u0EBD': 'ีย',
    '\u0EC0': 'เ',
    '\u0EC1': 'แ',
    '\u0EC2': 'โ',
    '\u0EC3': 'ใ',
    '\u0EC4': 'ไ',
    '\u0EC8': '่',
    '\u0EC9': '้',
    '\u0ECA': '๊',
    '\u0ECB': '๋',
    '\u0ECC': '์',
    '\u0EC6': 'ๆ',
    '₭': 'กีบ',
  };

  let out = '';
  for (const ch of preNormalized) {
    out += map[ch] !== undefined ? map[ch] : ch;
  }
  return out;
}

function describeMicError(err: unknown): {
  code: string;
  message: string;
  blockedByPolicy: boolean;
} {
  const e = err as { name?: string; message?: string } | undefined;
  const code = String(e?.name || 'Error');
  const rawMsg = String(e?.message || '').toLowerCase();

  if (code === 'NotSupportedContext') {
    return {
      code,
      blockedByPolicy: true,
      message: 'ບລາວເຊີບໍ່ອະນຸຍາດໄມໃນໜ້າເວັບນີ້ (ຕ້ອງໃຊ້ HTTPS ຫຼື ເປີດໃນແທັບໃໝ່).',
    };
  }
  if (
    code === 'NotAllowedError' ||
    code === 'PermissionDeniedError' ||
    code === 'SecurityError' ||
    rawMsg.includes('permission') ||
    rawMsg.includes('denied') ||
    rawMsg.includes('policy')
  ) {
    return {
      code,
      blockedByPolicy: true,
      message:
        'ຖືກບລັອກສິດໄມໂຄຣໂຟນ (ກວດເບິ່ງຮູບກະແຈ URL ຫຼື ກົດ "ເປີດໃນແທັບໃໝ່" ເພື່ອລົມຜ່ານໄມໄດ້ທັນທີ).',
    };
  }
  if (code === 'NotFoundError' || code === 'DevicesNotFoundError') {
    return {
      code,
      blockedByPolicy: false,
      message: 'ບໍ່ພົບໄມໂຄຣໂຟນໃນເຄື່ອງນີ້ — ກະລຸນາກວດສອບສາຍສຽບ ຫຼື Bluetooth Mic.',
    };
  }
  if (code === 'NotReadableError' || code === 'TrackStartError') {
    return {
      code,
      blockedByPolicy: false,
      message: 'ໄມໂຄຣໂຟນກຳລັງຖືກແອັບອື່ນໃຊ້ຢູ່ (ເຊັ່ນ Zoom, Meet, OBS) ກະລຸນາປິດແອັບອື່ນແລ້ວລອງໃໝ່.',
    };
  }
  return {
    code,
    blockedByPolicy: false,
    message: `ບໍ່ສາມາດເປີດໄມໄດ້ (${code}) — ກະລຸນາລອງໃໝ່ ຫຼື ພິມຄຳສັ່ງລຸ່ມນີ້.`,
  };
}

export const VoiceAssistantProvider: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const {
    settings,
    saveBusinessSettings,
    userProfile,
    hasPermission,
    products,
    tables,
    orders,
    activeBranchId,
  } = useCafe();

  const [prefs, setPrefs] = useState<VoiceAssistantConfig>(() =>
    loadStoredPrefs(settings.voiceAssistantConfig)
  );
  const [mode, setMode] = useState<AssistantMode>('off');
  const [expanded, setExpanded] = useState(false);
  const [quickSetupOpen, setQuickSetupOpen] = useState(false);
  const [draftName, setDraftName] = useState(prefs.assistantName);
  const [mutedAudioOut, setMutedAudioOut] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [liveReady, setLiveReady] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);
  const [speechRecError, setSpeechRecError] = useState<'blocked' | 'unsupported' | null>(null);
  const [micError, setMicError] = useState<{
    code: string;
    message: string;
    blockedByPolicy: boolean;
  } | null>(null);
  const [inputText, setInputText] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `ສະບາຍດີ! ຂ້ອຍຊື່ "${prefs.assistantName}" ພ້ອມຊ່ວຍຮັບອໍເດີ້, ເປີດໜ້າຈໍ, ແລະ ຄິດເງິນໃຫ້ແລ້ວ. ກົດປຸ່ມໄມດ້ານເທິງເພື່ອລົມກັນໄດ້ເລີຍ!`,
      ts: Date.now(),
    },
  ]);

  // Sync prefs if business settings update externally (e.g. from SettingsView)
  useEffect(() => {
    if (!settings.voiceAssistantConfig) return;
    setPrefs((prev) => {
      const next = {
        assistantName: settings.voiceAssistantConfig?.assistantName || prev.assistantName,
        voiceGender: settings.voiceAssistantConfig?.voiceGender || prev.voiceGender,
        voiceName: settings.voiceAssistantConfig?.voiceName || prev.voiceName,
        micDistance: settings.voiceAssistantConfig?.micDistance || prev.micDistance,
        quotaSaverMode: settings.voiceAssistantConfig?.quotaSaverMode ?? prev.quotaSaverMode,
      };
      setDraftName(next.assistantName);
      return next;
    });
  }, [settings.voiceAssistantConfig]);

  // Check voice server health on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/voice-health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && typeof d.configured === 'boolean') {
          setServerConfigured(d.configured);
        }
      })
      .catch(() => {
        if (!cancelled) setServerConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Pre-warm browser SpeechSynthesis voice list on mount so getVoices() is populated immediately
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const warm = () => {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // ignore
      }
    };
    warm();
    window.speechSynthesis.addEventListener?.('voiceschanged', warm);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', warm);
    };
  }, []);

  // Refs for low-latency audio/WebSocket/VAD lifecycle
  const modeRef = useRef<AssistantMode>(mode);
  modeRef.current = mode;
  const liveReadyRef = useRef<boolean>(liveReady);
  liveReadyRef.current = liveReady;
  const serverConfiguredRef = useRef<boolean | null>(serverConfigured);
  serverConfiguredRef.current = serverConfigured;
  const prefsRef = useRef<VoiceAssistantConfig>(prefs);
  prefsRef.current = prefs;
  const mutedRef = useRef(mutedAudioOut);
  mutedRef.current = mutedAudioOut;
  const productsRef = useRef(products);
  productsRef.current = products;
  const tablesRef = useRef(tables);
  tablesRef.current = tables;
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const activeBranchRef = useRef(activeBranchId);
  activeBranchRef.current = activeBranchId;

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inAudioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outAudioCtxRef = useRef<AudioContext | null>(null);
  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const wsVadWasSendingRef = useRef<boolean>(false);
  const playbackStartedAtRef = useRef<number>(0);
  const bargeInStreakRef = useRef<number>(0);
  const speechRecLangRef = useRef<'lo-LA' | 'th-TH'>('lo-LA');

  const recognitionRef = useRef<any>(null);
  const recognitionDisabledRef = useRef<boolean>(false);
  const lastSpeechRecAtRef = useRef<number>(0);

  const pendingSleepRef = useRef<boolean>(false);
  const turnCompletePendingSleepRef = useRef<boolean>(false);
  const silenceCheckinDoneRef = useRef<boolean>(false);
  const lastSpeechAtRef = useRef<number>(Date.now());
  const lastNoiseFloorRef = useRef<number>(0.005);
  const vadOpenUntilRef = useRef<number>(0);

  const prerollRingRef = useRef<Int16Array>(new Int16Array(PREROLL_SAMPLES));
  const prerollWriteIdxRef = useRef<number>(0);
  const prerollFilledRef = useRef<number>(0);

  // Client-side VAD utterance WAV recorder for when Live WS is unavailable or Quota-Saver is ON
  const vadCaptureActiveRef = useRef<boolean>(false);
  const vadCaptureChunksRef = useRef<Int16Array[]>([]);
  const vadCaptureSamplesRef = useRef<number>(0);
  const vadSpeechSamplesRef = useRef<number>(0);
  const vadSilenceStartAtRef = useRef<number>(0);
  const audioUploadInFlightRef = useRef<boolean>(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const httpHistoryRef = useRef<Array<{ role: 'user' | 'model'; text: string }>>([]);

  useEffect(() => {
    if (expanded && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [turns.length, expanded, liveTranscript]);

  const appendTurn = useCallback(
    (role: ChatTurn['role'], text: string, extra?: { blocked?: boolean; actionBadge?: string }) => {
      if (!text.trim()) return;
      setTurns((prev) => [
        ...prev.slice(-24),
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: text.trim(),
          blocked: extra?.blocked,
          actionBadge: extra?.actionBadge,
          ts: Date.now(),
        },
      ]);
      if (role !== 'system') {
        httpHistoryRef.current = [
          ...httpHistoryRef.current.slice(-5),
          { role: role === 'user' ? 'user' : 'model', text: text.trim() },
        ];
      }
    },
    []
  );

  const persistPrefs = useCallback(
    async (partial: Partial<VoiceAssistantConfig>) => {
      const merged: VoiceAssistantConfig = {
        ...prefsRef.current,
        ...partial,
      };
      setPrefs(merged);
      prefsRef.current = merged;
      if (partial.assistantName !== undefined) {
        setDraftName(merged.assistantName);
      }
      try {
        localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(merged));
      } catch {
        // ignore
      }
      if (gainNodeRef.current) {
        gainNodeRef.current.gain.value = MIC_DISTANCE_PRESETS[merged.micDistance].gain;
      }
      const canEdit = userProfile?.role === 'owner' || hasPermission('settings', 'edit');
      if (canEdit) {
        try {
          await saveBusinessSettings({ voiceAssistantConfig: merged });
        } catch {
          // ignore silent save failure
        }
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'context',
            context: buildLiveVoiceContextSnapshot(merged.assistantName, merged.voiceGender),
          })
        );
      }
    },
    [userProfile?.role, hasPermission, saveBusinessSettings]
  );

  // Stop any active playback on barge-in or mic stop
  const stopAllPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
    if (htmlAudioRef.current) {
      try {
        htmlAudioRef.current.pause();
        htmlAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      htmlAudioRef.current = null;
    }
    if (outAudioCtxRef.current) {
      nextPlayTimeRef.current = outAudioCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  // Must be safe to call synchronously inside click handlers at native OS output sample rate
  const ensureOutAudioCtx = useCallback((): AudioContext => {
    const AudioCtxCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!outAudioCtxRef.current || outAudioCtxRef.current.state === 'closed') {
      outAudioCtxRef.current = new AudioCtxCtor();
    }
    if (outAudioCtxRef.current.state === 'suspended') {
      void outAudioCtxRef.current.resume().catch(() => {});
    }
    return outAudioCtxRef.current;
  }, []);

  // Crisp Web Audio chime so laptop speakers always give audible feedback even if OS lacks Lao TTS
  const playFeedbackChime = useCallback(
    (kind: 'ready' | 'reply' | 'error') => {
      if (mutedRef.current) return;
      try {
        const ctx = ensureOutAudioCtx();
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;
        const notes =
          kind === 'ready'
            ? [659.25, 880]
            : kind === 'reply'
              ? [523.25, 659.25]
              : [329.63, 261.63];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.08);
          gain.gain.setValueAtTime(0.001, now + idx * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.08 + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.14);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.08);
          osc.stop(now + idx * 0.08 + 0.16);
        });
      } catch {
        // ignore audio chime errors
      }
    },
    [ensureOutAudioCtx]
  );

  const finishSleepTransitionIfReady = useCallback(() => {
    if (!pendingSleepRef.current) return;
    if (activeSourcesRef.current.size > 0 || htmlAudioRef.current) return;
    pendingSleepRef.current = false;
    turnCompletePendingSleepRef.current = false;
    if (wsRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'stop' }));
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setLiveReady(false);
    setMode('sleep');
  }, []);

  const enqueuePcm24kAudio = useCallback(
    (base64Pcm: string) => {
      if (mutedRef.current) return;
      const ctx = ensureOutAudioCtx();
      const bytes = base64ToUint8(base64Pcm);
      const samples = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
      if (samples.length === 0) return;
      const floatBuf = new Float32Array(samples.length);
      for (let i = 0; i < samples.length; i++) {
        floatBuf[i] = samples[i] / 32768;
      }
      const audioBuf = ctx.createBuffer(1, floatBuf.length, SAMPLE_RATE_OUT);
      audioBuf.getChannelData(0).set(floatBuf);
      const source = ctx.createBufferSource();
      source.buffer = audioBuf;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
      nextPlayTimeRef.current = startAt + audioBuf.duration;

      if (activeSourcesRef.current.size === 0) {
        playbackStartedAtRef.current = Date.now();
        bargeInStreakRef.current = 0;
      }
      activeSourcesRef.current.add(source);
      if (modeRef.current !== 'sleep' && modeRef.current !== 'off') {
        setMode('speaking');
      }
      lastSpeechAtRef.current = Date.now();

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          if (pendingSleepRef.current && turnCompletePendingSleepRef.current) {
            setTimeout(() => finishSleepTransitionIfReady(), 250);
          } else if (modeRef.current === 'speaking') {
            setMode('listening');
          }
        }
      };
      source.start(startAt);
    },
    [ensureOutAudioCtx, finishSleepTransitionIfReady]
  );

  const speakBrowserFallback = useCallback(
    (text: string, onDone?: () => void) => {
      if (mutedRef.current) {
        onDone?.();
        return;
      }
      playFeedbackChime('reply');
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onDone?.();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const voices = window.speechSynthesis.getVoices() || [];
        const laoVoice = voices.find((v) => v.lang.toLowerCase().startsWith('lo'));
        const thaiVoice = voices.find((v) => v.lang.toLowerCase().startsWith('th'));
        const chosenVoice = laoVoice || thaiVoice || voices.find((v) => v.default) || voices[0];
        const useThaiPhonetic = !laoVoice;
        const utter = new SpeechSynthesisUtterance(
          useThaiPhonetic ? laoToThaiPhonetic(text) : text
        );
        if (chosenVoice) {
          utter.voice = chosenVoice;
        }
        utter.lang = chosenVoice?.lang || 'th-TH';
        utter.rate = 0.98;
        playbackStartedAtRef.current = Date.now();
        bargeInStreakRef.current = 0;
        utter.onend = () => {
          if (modeRef.current === 'speaking') setMode('listening');
          onDone?.();
        };
        utter.onerror = () => {
          if (modeRef.current === 'speaking') setMode('listening');
          onDone?.();
        };
        if (modeRef.current !== 'off') setMode('speaking');
        window.speechSynthesis.speak(utter);
      } catch {
        onDone?.();
      }
    },
    [playFeedbackChime]
  );

  const triggerQuotaCooldown = useCallback((sec = 20) => {
    setCooldownSec(sec);
    setLiveReady(false);
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setMode('cooldown');
  }, []);

  // Speak text using /api/voice-tts (Gemini TTS when key is set, or free server MP3 TTS when keyless), with browser fallback
  const speakViaHttpTts = useCallback(
    async (text: string, goSleepAfter = false) => {
      if (!text.trim()) {
        if (goSleepAfter) setMode('sleep');
        return;
      }
      if (mutedRef.current) {
        if (goSleepAfter) setMode('sleep');
        return;
      }
      if (modeRef.current === 'cooldown') {
        speakBrowserFallback(text, () => {
          if (goSleepAfter) setMode('sleep');
        });
        return;
      }

      try {
        const res = await fetch('/api/voice-tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voiceName: prefsRef.current.voiceName,
            voiceGender: prefsRef.current.voiceGender,
          }),
        });
        if (res.status === 429) {
          triggerQuotaCooldown(20);
          speakBrowserFallback(text, () => {
            if (goSleepAfter) setMode('sleep');
          });
          return;
        }
        if (!res.ok) throw new Error('TTS failed');
        const data = await res.json();
        if (!data.audioBase64) throw new Error('Missing TTS audio');

        const mime = data.mimeType || 'audio/wav';
        try {
          const bytes = base64ToUint8(data.audioBase64);
          const ctx = ensureOutAudioCtx();
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }
          const arrayBuf = new Uint8Array(bytes).buffer;
          const decoded = await ctx.decodeAudioData(arrayBuf);
          stopAllPlayback();

          const src = ctx.createBufferSource();
          src.buffer = decoded;
          src.connect(ctx.destination);
          playbackStartedAtRef.current = Date.now();
          bargeInStreakRef.current = 0;
          activeSourcesRef.current.add(src);
          setMode('speaking');
          lastSpeechAtRef.current = Date.now();
          src.onended = () => {
            activeSourcesRef.current.delete(src);
            if (goSleepAfter) {
              setMode('sleep');
            } else if (activeSourcesRef.current.size === 0 && modeRef.current === 'speaking') {
              setMode('listening');
            }
          };
          src.start();
        } catch {
          // HTML5 Audio fallback if Web Audio decodeAudioData fails on a specific browser
          stopAllPlayback();
          const audioEl = new Audio(`data:${mime};base64,${data.audioBase64}`);
          htmlAudioRef.current = audioEl;
          playbackStartedAtRef.current = Date.now();
          bargeInStreakRef.current = 0;
          setMode('speaking');
          lastSpeechAtRef.current = Date.now();
          audioEl.onended = () => {
            if (htmlAudioRef.current === audioEl) htmlAudioRef.current = null;
            if (goSleepAfter) {
              setMode('sleep');
            } else if (modeRef.current === 'speaking') {
              setMode('listening');
            }
          };
          audioEl.onerror = () => {
            if (htmlAudioRef.current === audioEl) htmlAudioRef.current = null;
            speakBrowserFallback(text, () => {
              if (goSleepAfter) setMode('sleep');
            });
          };
          await audioEl.play();
        }
      } catch {
        speakBrowserFallback(text, () => {
          if (goSleepAfter) setMode('sleep');
        });
      }
    },
    [ensureOutAudioCtx, speakBrowserFallback, stopAllPlayback, triggerQuotaCooldown]
  );

  // Execute tool calls + speak response helper shared by text and audio fallback
  const executeServerResponsePayload = useCallback(
    async (
      transcript: string,
      data: { replyText?: string; toolCalls?: Array<{ name: string; args?: Record<string, any> }> }
    ) => {
      if (transcript && isRestrictedSecurityIntent(transcript)) {
        const msg =
          'ຂໍອະໄພ ລະບົບສຽງບໍ່ໄດ້ຮັບອະນຸຍາດໃຫ້ເຂົ້າເຖິງການຕັ້ງຄ່າລະບົບ ຫຼື ຂໍ້ມູນຄວາມປອດໄພ ກະລຸນາກົດຈັດການເອງດ້ວຍມືເດີ້.';
        appendTurn('assistant', msg, { blocked: true, actionBadge: '🔒 ຄວາມປອດໄພ' });
        await speakViaHttpTts(msg);
        return;
      }

      const incomingCalls = Array.isArray(data.toolCalls) ? data.toolCalls : [];
      const toolResults: string[] = [];
      let shouldSleep = false;
      let blockedAny = false;

      if (incomingCalls.length > 0) {
        for (const tc of incomingCalls) {
          const r = await executeVoiceToolCall(tc.name, tc.args || {});
          if (r.enterSleep) shouldSleep = true;
          if (r.blocked) blockedAny = true;
          if (r.messageLo) toolResults.push(r.messageLo);
        }
      } else if (transcript) {
        // Check local deterministic parser if model only transcribed/chatted
        const localMatch = tryParseLocalVoiceCommand(transcript, {
          assistantName: prefsRef.current.assistantName,
          products: productsRef.current,
          tables: tablesRef.current,
          orders: ordersRef.current,
          activeBranchId: activeBranchRef.current,
        });
        if (localMatch) {
          for (const call of localMatch.toolCalls) {
            const r = await executeVoiceToolCall(call.name, call.args);
            if (r.enterSleep) shouldSleep = true;
            if (r.blocked) blockedAny = true;
            if (r.messageLo) toolResults.push(r.messageLo);
          }
          const spoken = localMatch.replyLo || toolResults.join(' ') || 'ໂດຍ ເຮັດໃຫ້ແລ້ວເດີ້!';
          appendTurn('assistant', spoken, {
            blocked: blockedAny,
            actionBadge: blockedAny ? '🔒 ບໍ່ອະນຸຍາດ' : '✅ ສຳເລັດ',
          });
          await speakViaHttpTts(spoken, shouldSleep);
          return;
        }
      }

      const spoken =
        String(data.replyText || '').trim() || toolResults.join(' ') || 'ໂດຍ ຮັບຊາບແລ້ວເດີ້!';

      appendTurn('assistant', spoken, {
        blocked: blockedAny,
        actionBadge: blockedAny
          ? '🔒 ບໍ່ອະນຸຍາດ'
          : incomingCalls.length > 0
            ? '✅ ດຳເນີນການແລ້ວ'
            : undefined,
      });
      await speakViaHttpTts(spoken, shouldSleep);
    },
    [appendTurn, speakViaHttpTts]
  );

  // Run Path B (local zero-quota parser first, then HTTP gemini-3.5-flash-lite if needed)
  const processCommandTextViaLocalOrHttp = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      if (!clean) return;
      appendTurn('user', clean);
      lastSpeechAtRef.current = Date.now();
      silenceCheckinDoneRef.current = false;

      if (isRestrictedSecurityIntent(clean)) {
        const msg =
          'ຂໍອະໄພ ລະບົບສຽງບໍ່ໄດ້ຮັບອະນຸຍາດໃຫ້ເຂົ້າເຖິງການຕັ້ງຄ່າລະບົບ ຫຼື ຂໍ້ມູນຄວາມປອດໄພ ກະລຸນາກົດຈັດການເອງດ້ວຍມືເດີ້.';
        appendTurn('assistant', msg, { blocked: true, actionBadge: '🔒 ຄວາມປອດໄພ' });
        await speakViaHttpTts(msg);
        return;
      }

      // 1. Check zero-quota local deterministic parser
      const localMatch = tryParseLocalVoiceCommand(clean, {
        assistantName: prefsRef.current.assistantName,
        products: productsRef.current,
        tables: tablesRef.current,
        orders: ordersRef.current,
        activeBranchId: activeBranchRef.current,
      });

      if (localMatch) {
        let combinedReply = localMatch.replyLo;
        let shouldSleep = false;
        let lastBadge: string | undefined;

        for (const call of localMatch.toolCalls) {
          const result = await executeVoiceToolCall(call.name, call.args);
          if (result.enterSleep) shouldSleep = true;
          if (!combinedReply && result.messageLo) combinedReply = result.messageLo;
          lastBadge = result.blocked ? '🔒 ບໍ່ອະນຸຍາດ' : result.ok ? '✅ ສຳເລັດ (0 Quota)' : '⚠️ ແຈ້ງເຕືອນ';
        }
        const finalSay = combinedReply || 'ໂດຍ ເຮັດໃຫ້ແລ້ວເດີ້!';
        appendTurn('assistant', finalSay, { actionBadge: lastBadge });
        await speakViaHttpTts(finalSay, shouldSleep);
        return;
      }

      if (modeRef.current === 'cooldown') {
        const waitMsg = `ຕອນນີ້ໂຄຕ້າ AI ຟຣີກຳລັງພັກ ${cooldownSec} ວິນາທີ — ລອງສັ່ງຄຳສັ່ງຫຼັກເຊັ່ນ "ໂຕະ 1 ເຝີ 1 ຖ້ວຍ" ຫຼື ລໍຖ້າບຶດໜຶ່ງເດີ້.`;
        appendTurn('assistant', waitMsg);
        speakBrowserFallback(waitMsg);
        return;
      }

      // Free Keyless Mode (no GEMINI_API_KEY needed): respond conversationally & speak aloud via free /api/voice-tts
      if (serverConfiguredRef.current === false) {
        const reply = buildFreeConversationalFallback(clean, prefsRef.current.assistantName);
        appendTurn('assistant', reply);
        await speakViaHttpTts(reply);
        return;
      }

      // 2. Call free /api/voice-command (gemini-3.5-flash-lite)
      try {
        const res = await fetch('/api/voice-command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: clean,
            history: httpHistoryRef.current.slice(-6),
            context: buildLiveVoiceContextSnapshot(
              prefsRef.current.assistantName,
              prefsRef.current.voiceGender
            ),
          }),
        });
        if (res.status === 429) {
          triggerQuotaCooldown(20);
          return;
        }
        if (res.status === 503) {
          setServerConfigured(false);
          serverConfiguredRef.current = false;
          const reply = buildFreeConversationalFallback(clean, prefsRef.current.assistantName);
          appendTurn('assistant', reply);
          await speakViaHttpTts(reply);
          return;
        }
        if (!res.ok) throw new Error('Command request failed');
        const data = await res.json();
        await executeServerResponsePayload(clean, data);
      } catch {
        const reply = buildFreeConversationalFallback(clean, prefsRef.current.assistantName);
        appendTurn('assistant', reply);
        await speakViaHttpTts(reply);
      }
    },
    [appendTurn, cooldownSec, executeServerResponsePayload, speakBrowserFallback, speakViaHttpTts, triggerQuotaCooldown]
  );

  // Send captured VAD WAV utterance via /api/voice-command (audioBase64 -> gemini-3.5-transcribe + flash-lite)
  const processAudioWavViaHttp = useCallback(
    async (pcmSamples: Int16Array) => {
      if (
        audioUploadInFlightRef.current ||
        modeRef.current === 'off' ||
        modeRef.current === 'cooldown' ||
        serverConfiguredRef.current === false
      ) {
        return;
      }

      audioUploadInFlightRef.current = true;
      setIsTranscribing(true);
      setLiveTranscript('ກຳລັງຟັງ & ຖອດສຽງ...');

      try {
        const audioBase64 = encodeInt16ToWavBase64(pcmSamples, SAMPLE_RATE_IN);
        const res = await fetch('/api/voice-command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            audioMimeType: 'audio/wav',
            history: httpHistoryRef.current.slice(-6),
            context: buildLiveVoiceContextSnapshot(
              prefsRef.current.assistantName,
              prefsRef.current.voiceGender
            ),
          }),
        });
        if (res.status === 429) {
          triggerQuotaCooldown(20);
          return;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        const transcript = String(data.transcript || '').trim();
        if (!transcript) {
          return;
        }

        appendTurn('user', transcript);
        lastSpeechAtRef.current = Date.now();
        silenceCheckinDoneRef.current = false;
        await executeServerResponsePayload(transcript, data);
      } catch {
        // Keep microphone ready without breaking conversation
      } finally {
        audioUploadInFlightRef.current = false;
        setIsTranscribing(false);
        setLiveTranscript('');
      }
    },
    [appendTurn, executeServerResponsePayload, triggerQuotaCooldown]
  );

  const readPrerollOrdered = useCallback((): Int16Array | null => {
    const ring = prerollRingRef.current;
    const filled = prerollFilledRef.current;
    const writeIdx = prerollWriteIdxRef.current;
    if (filled <= 0) return null;

    const ordered = new Int16Array(filled);
    if (filled < PREROLL_SAMPLES) {
      ordered.set(ring.subarray(0, filled));
    } else {
      const firstPart = PREROLL_SAMPLES - writeIdx;
      ordered.set(ring.subarray(writeIdx), 0);
      ordered.set(ring.subarray(0, writeIdx), firstPart);
    }
    return ordered;
  }, []);

  // Flush circular 1.2s pre-roll PCM buffer into WebSocket so beginning of speech is never clipped
  const flushPrerollToWs = useCallback(
    (ws: WebSocket) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const ordered = readPrerollOrdered();
      if (!ordered) return;

      const chunkSize = 2048;
      for (let i = 0; i < ordered.length; i += chunkSize) {
        const slice = ordered.subarray(i, Math.min(ordered.length, i + chunkSize));
        ws.send(JSON.stringify({ type: 'audio', data: int16ToBase64(slice) }));
      }
      prerollFilledRef.current = 0;
      prerollWriteIdxRef.current = 0;
    },
    [readPrerollOrdered]
  );

  // Connect WebSocket to /api/voice-live (gemini-4-live)
  const connectLiveWs = useCallback(
    (flushPreRollOnReady = false) => {
      if (
        prefsRef.current.quotaSaverMode ||
        serverConfiguredRef.current === false ||
        modeRef.current === 'cooldown'
      ) {
        return;
      }
      if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) {
        return;
      }

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/api/voice-live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            voiceName: prefsRef.current.voiceName,
            voiceGender: prefsRef.current.voiceGender,
            context: buildLiveVoiceContextSnapshot(
              prefsRef.current.assistantName,
              prefsRef.current.voiceGender
            ),
          })
        );
      };

      ws.onmessage = async (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          setLiveReady(true);
          liveReadyRef.current = true;
          if (flushPreRollOnReady) {
            flushPrerollToWs(ws);
          }
          return;
        }

        if (msg.type === 'inputTranscript' && msg.text) {
          setLiveTranscript(msg.text);
          lastSpeechAtRef.current = Date.now();
          silenceCheckinDoneRef.current = false;
          if (isRestrictedSecurityIntent(msg.text)) {
            stopAllPlayback();
            appendTurn('user', msg.text);
            const blockMsg =
              'ຂໍອະໄພ ລະບົບສຽງບໍ່ໄດ້ຮັບອະນຸຍາດໃຫ້ເຂົ້າເຖິງການຕັ້ງຄ່າລະບົບ ຫຼື ຂໍ້ມູນຄວາມປອດໄພ.';
            appendTurn('assistant', blockMsg, { blocked: true, actionBadge: '🔒 ບໍ່ອະນຸຍາດ' });
          }
          return;
        }

        if (msg.type === 'outputTranscript' && msg.text) {
          setLiveTranscript('');
          appendTurn('assistant', msg.text);
          return;
        }

        if (msg.type === 'audio' && msg.data) {
          enqueuePcm24kAudio(msg.data);
          return;
        }

        if (msg.type === 'interrupted') {
          stopAllPlayback();
          return;
        }

        if (msg.type === 'turnComplete') {
          if (pendingSleepRef.current) {
            turnCompletePendingSleepRef.current = true;
            setTimeout(() => finishSleepTransitionIfReady(), 320);
          } else if (activeSourcesRef.current.size === 0 && modeRef.current === 'speaking') {
            setMode('listening');
          }
          return;
        }

        if (msg.type === 'toolCall') {
          lastSpeechAtRef.current = Date.now();
          const res = await executeVoiceToolCall(msg.name, msg.args || {});
          if (res.enterSleep) {
            pendingSleepRef.current = true;
          }
          appendTurn('system', res.messageLo, {
            blocked: res.blocked,
            actionBadge: res.blocked ? '🔒 ບໍ່ອະນຸຍາດ' : res.ok ? '✅ ດຳເນີນການ' : '⚠️ ແຈ້ງເຕືອນ',
          });
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'toolResponse',
                responses: [
                  {
                    id: msg.id,
                    name: msg.name,
                    response: { ok: res.ok, message: res.messageLo, ...(res.data || {}) },
                  },
                ],
              })
            );
          }
          return;
        }

        if (msg.type === 'error' || msg.type === 'closed') {
          setLiveReady(false);
          liveReadyRef.current = false;
          if (msg.quotaExhausted || msg.code === 429) {
            triggerQuotaCooldown(msg.cooldownSec || 20);
          } else if (msg.type === 'error' && msg.message) {
            if (msg.code === 503) {
              setServerConfigured(false);
              serverConfiguredRef.current = false;
            }
            appendTurn('system', `⚠️ Live Voice: ${msg.message}`);
            setExpanded(true);
          }
        }
      };

      ws.onerror = () => {
        setLiveReady(false);
        liveReadyRef.current = false;
      };

      ws.onclose = () => {
        setLiveReady(false);
        liveReadyRef.current = false;
        if (wsRef.current === ws) wsRef.current = null;
      };
    },
    [
      appendTurn,
      enqueuePcm24kAudio,
      finishSleepTransitionIfReady,
      flushPrerollToWs,
      stopAllPlayback,
      triggerQuotaCooldown,
    ]
  );

  const wakeFromSleep = useCallback(
    (seedText?: string) => {
      // Unlock audio playback synchronously on user gesture if clicked
      try {
        ensureOutAudioCtx();
      } catch {
        // ignore
      }
      pendingSleepRef.current = false;
      turnCompletePendingSleepRef.current = false;
      silenceCheckinDoneRef.current = false;
      lastSpeechAtRef.current = Date.now();
      setMode('listening');
      if (seedText && seedText.trim()) {
        void processCommandTextViaLocalOrHttp(seedText);
      } else if (!prefsRef.current.quotaSaverMode && serverConfiguredRef.current !== false) {
        connectLiveWs(true);
      }
    },
    [connectLiveWs, ensureOutAudioCtx, processCommandTextViaLocalOrHttp]
  );

  const finalizeVadUtterance = useCallback(() => {
    const chunks = vadCaptureChunksRef.current;
    const speechSamples = vadSpeechSamplesRef.current;
    vadCaptureActiveRef.current = false;
    vadCaptureChunksRef.current = [];
    vadCaptureSamplesRef.current = 0;
    vadSpeechSamplesRef.current = 0;
    vadSilenceStartAtRef.current = 0;

    if (chunks.length === 0 || speechSamples < MIN_SPEECH_SAMPLES) {
      return;
    }
    const merged = concatInt16Chunks(chunks);

    // Give browser SpeechRecognition a short grace window (~280ms) to emit its local transcript first
    window.setTimeout(() => {
      const recentlyRecognizedByBrowser = Date.now() - lastSpeechRecAtRef.current < 1800;
      const liveWsIsHandling =
        !prefsRef.current.quotaSaverMode &&
        wsRef.current?.readyState === WebSocket.OPEN &&
        liveReadyRef.current;

      if (!recentlyRecognizedByBrowser && !liveWsIsHandling && modeRef.current === 'listening') {
        void processAudioWavViaHttp(merged);
      }
    }, 280);
  }, [processAudioWavViaHttp]);

  // Start persistent microphone + native AudioContext + resampler + VAD WAV capture + Live WS
  const startListening = useCallback(async () => {
    // Unlock output AudioContext synchronously inside user click handler before any await
    try {
      ensureOutAudioCtx();
    } catch {
      // ignore
    }

    setMicError(null);

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const diag = describeMicError({ name: 'NotSupportedContext' });
      setMicError(diag);
      appendTurn('system', diag.message);
      setExpanded(true);
      setMode('off');
      return;
    }

    // Tear down any leftover stream first without losing error feedback
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inAudioCtxRef.current && inAudioCtxRef.current.state !== 'closed') {
      await inAudioCtxRef.current.close().catch(() => {});
      inAudioCtxRef.current = null;
    }

    try {
      stopAllPlayback();
      pendingSleepRef.current = false;
      turnCompletePendingSleepRef.current = false;
      silenceCheckinDoneRef.current = false;
      lastSpeechAtRef.current = Date.now();
      vadCaptureActiveRef.current = false;
      vadCaptureChunksRef.current = [];
      vadCaptureSamplesRef.current = 0;
      vadSpeechSamplesRef.current = 0;
      vadSilenceStartAtRef.current = 0;

      // Do NOT force sampleRate: 16000 in getUserMedia — fall back cleanly to { audio: true }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr: any) {
        if (
          constraintErr?.name === 'OverconstrainedError' ||
          constraintErr?.name === 'ConstraintNotSatisfiedError' ||
          constraintErr?.name === 'NotSupportedError'
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }
      mediaStreamRef.current = stream;

      // Open input AudioContext at native OS sample rate (never force 16000Hz!) and resume it
      const AudioCtxCtor = window.AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new AudioCtxCtor();
      inAudioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const nativeSampleRate = ctx.sampleRate || 48000;
      const src = ctx.createMediaStreamSource(stream);

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 90;

      const gain = ctx.createGain();
      gain.gain.value = MIC_DISTANCE_PRESETS[prefsRef.current.micDistance].gain;
      gainNodeRef.current = gain;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 18;
      comp.ratio.value = 4;

      const proc = ctx.createScriptProcessor(2048, 1, 1);
      processorRef.current = proc;

      // Route through zero-gain sink so speakers never play mic feedback
      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      src.connect(highpass);
      highpass.connect(gain);
      gain.connect(comp);
      comp.connect(proc);
      proc.connect(silentSink);
      silentSink.connect(ctx.destination);

      proc.onaudioprocess = (e) => {
        const rawInput = e.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < rawInput.length; i++) {
          sumSq += rawInput[i] * rawInput[i];
        }
        const rms = Math.sqrt(sumSq / rawInput.length);
        setMicLevel(Math.min(1, rms * 10));

        // Resample native audio cleanly to 16kHz PCM
        const resampled = resampleFloat32To16k(rawInput, nativeSampleRate);
        const pcm = float32ToInt16(resampled);

        // Always append into 1.2s circular pre-roll ring buffer
        const ring = prerollRingRef.current;
        let wIdx = prerollWriteIdxRef.current;
        for (let i = 0; i < pcm.length; i++) {
          ring[wIdx] = pcm[i];
          wIdx = (wIdx + 1) % PREROLL_SAMPLES;
        }
        prerollWriteIdxRef.current = wIdx;
        prerollFilledRef.current = Math.min(PREROLL_SAMPLES, prerollFilledRef.current + pcm.length);

        const ws = wsRef.current;
        const liveWsActive =
          !prefsRef.current.quotaSaverMode &&
          ws !== null &&
          ws.readyState === WebSocket.OPEN &&
          liveReadyRef.current;

        const preset = MIC_DISTANCE_PRESETS[prefsRef.current.micDistance];
        const gateThreshold = Math.max(
          preset.minRms,
          lastNoiseFloorRef.current * preset.vadMultiplier
        );

        const now = Date.now();
        const isSpeechFrame = rms > gateThreshold;
        if (isSpeechFrame) {
          vadOpenUntilRef.current = now + (liveWsActive ? 550 : 900);
          if (modeRef.current === 'listening') {
            lastSpeechAtRef.current = now;
            silenceCheckinDoneRef.current = false;
          }
          // Fast & safe laptop speaker barge-in: ignore initial 400ms speaker transient, interrupt after 2 speech frames
          const playbackAge = now - playbackStartedAtRef.current;
          const bargeInThreshold = Math.max(0.06, gateThreshold * 3.2);
          const hasBrowserTts =
            typeof window !== 'undefined' &&
            'speechSynthesis' in window &&
            window.speechSynthesis.speaking;
          if (
            modeRef.current === 'speaking' &&
            playbackAge > 400 &&
            rms > bargeInThreshold &&
            (activeSourcesRef.current.size > 0 || htmlAudioRef.current || hasBrowserTts)
          ) {
            bargeInStreakRef.current += 1;
            if (bargeInStreakRef.current >= 2) {
              bargeInStreakRef.current = 0;
              stopAllPlayback();
              setMode('listening');
              vadOpenUntilRef.current = now + (liveWsActive ? 550 : 900);
            }
          } else {
            bargeInStreakRef.current = 0;
          }
        } else {
          bargeInStreakRef.current = 0;
          lastNoiseFloorRef.current = lastNoiseFloorRef.current * 0.96 + rms * 0.04;
        }

        if (modeRef.current !== 'listening' && modeRef.current !== 'speaking') {
          return;
        }

        if (liveWsActive) {
          // Reset local VAD WAV buffer when Live WS is streaming
          if (vadCaptureActiveRef.current) {
            vadCaptureActiveRef.current = false;
            vadCaptureChunksRef.current = [];
            vadCaptureSamplesRef.current = 0;
            vadSpeechSamplesRef.current = 0;
            vadSilenceStartAtRef.current = 0;
          }
          if (now <= vadOpenUntilRef.current) {
            if (!wsVadWasSendingRef.current) {
              wsVadWasSendingRef.current = true;
              flushPrerollToWs(ws);
            } else {
              ws.send(JSON.stringify({ type: 'audio', data: int16ToBase64(pcm) }));
            }
          } else if (wsVadWasSendingRef.current) {
            wsVadWasSendingRef.current = false;
            ws.send(JSON.stringify({ type: 'audioStreamEnd' }));
          }
          return;
        }
        wsVadWasSendingRef.current = false;

        // Local VAD Utterance WAV recorder for Quota-Saver / Non-WS fallback
        if (modeRef.current === 'listening' && !audioUploadInFlightRef.current) {
          if (isSpeechFrame) {
            if (!vadCaptureActiveRef.current) {
              vadCaptureActiveRef.current = true;
              vadCaptureChunksRef.current = [];
              vadCaptureSamplesRef.current = 0;
              vadSpeechSamplesRef.current = 0;
              vadSilenceStartAtRef.current = 0;
              const preroll = readPrerollOrdered();
              if (preroll && preroll.length > 0) {
                vadCaptureChunksRef.current.push(preroll);
                vadCaptureSamplesRef.current += preroll.length;
              }
            }
            vadCaptureChunksRef.current.push(pcm);
            vadCaptureSamplesRef.current += pcm.length;
            vadSpeechSamplesRef.current += pcm.length;
            vadSilenceStartAtRef.current = 0;

            if (vadCaptureSamplesRef.current >= MAX_UTTERANCE_SAMPLES) {
              finalizeVadUtterance();
            }
          } else if (vadCaptureActiveRef.current) {
            vadCaptureChunksRef.current.push(pcm);
            vadCaptureSamplesRef.current += pcm.length;
            if (vadSilenceStartAtRef.current === 0) {
              vadSilenceStartAtRef.current = now;
            }
            if (
              now - vadSilenceStartAtRef.current >= VAD_END_SILENCE_MS ||
              vadCaptureSamplesRef.current >= MAX_UTTERANCE_SAMPLES
            ) {
              finalizeVadUtterance();
            }
          }
        }
      };

      recognitionDisabledRef.current = false;
      speechRecLangRef.current = 'lo-LA';

      setMode('listening');
      setExpanded(true);
      playFeedbackChime('ready');
      if (!prefsRef.current.quotaSaverMode && serverConfiguredRef.current !== false) {
        connectLiveWs(true);
      }
    } catch (err) {
      const diag = describeMicError(err);
      setMicError(diag);
      appendTurn('system', diag.message);
      playFeedbackChime('error');
      setExpanded(true);
      setMode('off');
    }
  }, [
    appendTurn,
    connectLiveWs,
    ensureOutAudioCtx,
    finalizeVadUtterance,
    flushPrerollToWs,
    playFeedbackChime,
    readPrerollOrdered,
    stopAllPlayback,
  ]);

  // Run browser SpeechRecognition ONLY in sleep mode, quota-saver mode, or when server key is unconfigured
  // so it never contends with AudioContext + Live WebSocket microphone capture during real-time conversation.
  useEffect(() => {
    const shouldUseBrowserRec =
      mode !== 'off' &&
      mode !== 'cooldown' &&
      (mode === 'sleep' || prefs.quotaSaverMode || serverConfigured === false);

    if (!shouldUseBrowserRec) {
      if (recognitionRef.current) {
        const rec = recognitionRef.current;
        recognitionRef.current = null;
        recognitionDisabledRef.current = true;
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
      return;
    }

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      if (serverConfigured === false) setSpeechRecError('unsupported');
      return;
    }
    if (recognitionRef.current) return;

    recognitionDisabledRef.current = false;
    setSpeechRecError(null);
    const rec = new SR();
    rec.lang = speechRecLangRef.current;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event: any) => {
      const lastIdx = event.results.length - 1;
      const resItem = event.results[lastIdx];
      const transcript = String(resItem?.[0]?.transcript || '').trim();
      if (!transcript) return;
      setSpeechRecError(null);

      // Immediate speech interruption (barge-in) while assistant is talking
      if (
        modeRef.current === 'speaking' &&
        Date.now() - playbackStartedAtRef.current > 450 &&
        transcript.length >= 2
      ) {
        stopAllPlayback();
        setMode('listening');
      }

      if (!resItem.isFinal) {
        if (modeRef.current === 'listening' || modeRef.current === 'speaking') {
          setLiveTranscript(transcript);
        }
        return;
      }

      setLiveTranscript('');
      lastSpeechRecAtRef.current = Date.now();

      if (modeRef.current === 'sleep') {
        if (
          containsWakeOrOrderKeywords(
            transcript,
            prefsRef.current.assistantName,
            productsRef.current,
            tablesRef.current
          )
        ) {
          wakeFromSleep(transcript);
        }
        return;
      }

      if (
        prefsRef.current.quotaSaverMode ||
        !wsRef.current ||
        wsRef.current.readyState !== WebSocket.OPEN ||
        !liveReadyRef.current
      ) {
        void processCommandTextViaLocalOrHttp(transcript);
      }
    };
    rec.onend = () => {
      if (
        !recognitionDisabledRef.current &&
        modeRef.current !== 'off' &&
        modeRef.current !== 'cooldown' &&
        recognitionRef.current === rec
      ) {
        try {
          rec.lang = speechRecLangRef.current;
          rec.start();
        } catch {
          window.setTimeout(() => {
            if (
              !recognitionDisabledRef.current &&
              modeRef.current !== 'off' &&
              recognitionRef.current === rec
            ) {
              try {
                rec.lang = speechRecLangRef.current;
                rec.start();
              } catch {
                // ignore
              }
            }
          }, 160);
        }
      }
    };
    rec.onerror = (event: any) => {
      const errCode = String(event?.error || '');
      if (errCode === 'language-not-supported' && speechRecLangRef.current === 'lo-LA') {
        speechRecLangRef.current = 'th-TH';
        return;
      }
      if (
        errCode === 'not-allowed' ||
        errCode === 'service-not-allowed' ||
        errCode === 'audio-capture' ||
        errCode === 'language-not-supported'
      ) {
        recognitionDisabledRef.current = true;
        setSpeechRecError(errCode === 'language-not-supported' ? 'unsupported' : 'blocked');
      }
    };
    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      recognitionDisabledRef.current = true;
      setSpeechRecError('blocked');
    }

    return () => {
      if (recognitionRef.current === rec) {
        recognitionRef.current = null;
        recognitionDisabledRef.current = true;
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [
    mode,
    prefs.quotaSaverMode,
    serverConfigured,
    stopAllPlayback,
    wakeFromSleep,
    processCommandTextViaLocalOrHttp,
  ]);

  const stopListening = useCallback(() => {
    stopAllPlayback();
    pendingSleepRef.current = false;
    turnCompletePendingSleepRef.current = false;
    vadCaptureActiveRef.current = false;
    vadCaptureChunksRef.current = [];
    vadCaptureSamplesRef.current = 0;
    vadSpeechSamplesRef.current = 0;
    vadSilenceStartAtRef.current = 0;

    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      recognitionDisabledRef.current = true;
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    if (wsRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'stop' }));
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (inAudioCtxRef.current) {
      void inAudioCtxRef.current.close().catch(() => {});
      inAudioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setLiveReady(false);
    liveReadyRef.current = false;
    setMicLevel(0);
    setLiveTranscript('');
    setMode('off');
  }, [stopAllPlayback]);

  // 20s Quota Cooldown countdown timer
  useEffect(() => {
    if (mode !== 'cooldown' || cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setCooldownSec((prev) => {
        if (prev <= 1) {
          setMode(mediaStreamRef.current ? 'listening' : 'off');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [mode, cooldownSec]);

  // 35s Silence check-in -> auto Sleep mode
  useEffect(() => {
    if (mode !== 'listening') return;
    const id = window.setInterval(() => {
      const idleFor = Date.now() - lastSpeechAtRef.current;
      if (!silenceCheckinDoneRef.current && idleFor >= SILENCE_SLEEP_MS) {
        silenceCheckinDoneRef.current = true;
        const msg = `ມີຫຍັງໃຫ້ ${prefsRef.current.assistantName} ຊ່ວຍຕື່ມບໍ? ຖ້າຍັງບໍ່ມີ ຂໍພັກຜ່ອນກ່ອນເດີ້`;
        appendTurn('assistant', msg);
        void speakViaHttpTts(msg);
      } else if (
        silenceCheckinDoneRef.current &&
        idleFor >= SILENCE_SLEEP_MS + CHECKIN_GRACE_MS &&
        activeSourcesRef.current.size === 0 &&
        !htmlAudioRef.current
      ) {
        if (wsRef.current) {
          try {
            wsRef.current.send(JSON.stringify({ type: 'stop' }));
            wsRef.current.close();
          } catch {
            // ignore
          }
          wsRef.current = null;
        }
        setLiveReady(false);
        liveReadyRef.current = false;
        setMode('sleep');
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [mode, appendTurn, speakViaHttpTts]);

  // Clean up mic & WebSocket on unmount
  useEffect(() => {
    return () => {
      stopListening();
      if (outAudioCtxRef.current && outAudioCtxRef.current.state !== 'closed') {
        void outAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopListening]);

  // Sync POS/Orders context to open Live session
  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN && liveReady) {
      wsRef.current.send(
        JSON.stringify({
          type: 'context',
          context: buildLiveVoiceContextSnapshot(prefs.assistantName, prefs.voiceGender),
        })
      );
    }
  }, [orders.length, tables.length, products.length, liveReady, prefs.assistantName, prefs.voiceGender]);

  const handleSubmitText = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputText.trim();
    if (!clean) return;
    setInputText('');

    try {
      ensureOutAudioCtx();
    } catch {
      // ignore
    }

    if (mode === 'sleep') {
      wakeFromSleep(clean);
      return;
    }

    if (wsRef.current?.readyState === WebSocket.OPEN && liveReady && !prefs.quotaSaverMode) {
      if (isRestrictedSecurityIntent(clean)) {
        await processCommandTextViaLocalOrHttp(clean);
        return;
      }
      const fast = tryParseLocalVoiceCommand(clean, {
        assistantName: prefs.assistantName,
        products,
        tables,
        orders,
        activeBranchId,
      });
      if (fast) {
        await processCommandTextViaLocalOrHttp(clean);
        return;
      }
      appendTurn('user', clean);
      wsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
      return;
    }

    await processCommandTextViaLocalOrHttp(clean);
  };

  const contextValue = useMemo<VoiceAssistantContextValue>(
    () => ({
      prefs,
      mode,
      expanded,
      setExpanded,
      cooldownSec,
      liveReady,
      isTranscribing,
      micLevel,
      micError,
      startListening,
      stopListening,
      wakeFromSleep,
    }),
    [
      prefs,
      mode,
      expanded,
      cooldownSec,
      liveReady,
      isTranscribing,
      micLevel,
      micError,
      startListening,
      stopListening,
      wakeFromSleep,
    ]
  );

  const openHref = typeof window !== 'undefined' ? window.location.href : '#';

  return (
    <VoiceAssistantContext.Provider value={contextValue}>
      {children}

      {/* Top-Right Dropdown Voice Conversation & Controls Drawer via Portal */}
      {expanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[70]"
              onClick={() => setExpanded(false)}
              aria-hidden="true"
            />
            <div className="fixed top-16 right-2 sm:right-6 z-[75] w-[370px] max-w-[calc(100vw-1rem)] rounded-2xl bg-[#FAF7F2] border-2 border-[#14532D]/25 shadow-2xl overflow-hidden">
              {/* Drawer Header */}
              <div className="bg-[#14532D] text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-amber-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate flex items-center gap-1.5">
                      <span>{prefs.assistantName}</span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/15">
                        {prefs.voiceGender === 'male' ? 'ສຽງຊາຍ' : 'ສຽງຍິງ'}
                      </span>
                    </div>
                    <div className="text-[10px] text-emerald-100/85 truncate">
                      {mode === 'listening'
                        ? isTranscribing
                          ? 'ກຳລັງແປສຽງເປັນຄຳສັ່ງ...'
                          : serverConfigured === false
                            ? 'ໂໝດສຽງຟຣີ (ບໍ່ຕ້ອງໃຊ້ API Key) ພ້ອມຟັງ'
                            : liveReady && !prefs.quotaSaverMode
                              ? 'Live Voice ພ້ອມຟັງສຽງແລ້ວ'
                              : 'ພ້ອມຟັງສຽງເວົ້າ (VAD + AI ຟຣີ)'
                        : mode === 'speaking'
                          ? 'ກຳລັງຕອບກັບ...'
                          : mode === 'sleep'
                            ? 'ໂໝດພັກ (Standby)'
                            : serverConfigured === false
                              ? 'ສົນທະນາສຽງຟຣີ · ກົດປຸ່ມໄມເພື່ອເລີ່ມ'
                              : 'ກົດປຸ່ມໄມເພື່ອເລີ່ມລົມ'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (mode === 'off') {
                        void startListening();
                      } else if (mode === 'sleep') {
                        wakeFromSleep();
                      } else {
                        stopListening();
                      }
                    }}
                    title={mode === 'off' ? 'ເປີດໄມ' : 'ປິດໄມ'}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                      mode === 'off'
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-white'
                        : 'bg-rose-500 hover:bg-rose-400 text-white'
                    }`}
                  >
                    {mode === 'off' ? (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        <span>ເປີດໄມ</span>
                      </>
                    ) : (
                      <>
                        <MicOff className="w-3.5 h-3.5" />
                        <span>ປິດໄມ</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMutedAudioOut((v) => !v)}
                    title={mutedAudioOut ? 'ເປີດສຽງຕອບ' : 'ປິດສຽງຕອບ'}
                    className="p-1.5 rounded-lg hover:bg-white/15 transition cursor-pointer"
                  >
                    {mutedAudioOut ? (
                      <VolumeX className="w-4 h-4 text-rose-200" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickSetupOpen((v) => !v)}
                    title="ປ່ຽນຊື່ & ສຽງຜູ້ຊ່ວຍ"
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      quickSetupOpen ? 'bg-amber-400 text-[#14532D]' : 'hover:bg-white/15'
                    }`}
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    className="p-1.5 rounded-lg hover:bg-white/15 transition cursor-pointer"
                    aria-label="Close voice assistant"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 100% Free Keyless Voice Mode Info & Controls */}
              {serverConfigured === false && (
                <div className="p-3 bg-emerald-50 border-b border-emerald-200 text-emerald-950 text-xs space-y-2">
                  <div className="flex items-start gap-2 font-bold">
                    <Sparkles className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
                    <span>ໂໝດສົນທະນາສຽງຟຣີ 100% (ບໍ່ຕ້ອງໃຊ້ GEMINI_API_KEY)</span>
                  </div>
                  <div className="text-[11px] text-emerald-900 leading-snug pl-6">
                    {speechRecError === 'blocked'
                      ? 'ໜ້າຕ່າງ Preview ຂອງ AI Studio ບລັອກລະບົບຟັງສຽງຟຣີ — ກົດ "ເປີດລົມໃນແທັບໃໝ່" ຜ່ານ Chrome ຫຼື Microsoft Edge ເພື່ອເວົ້າໂຕ້ຕອບກັນໄດ້ທັນທີ!'
                      : speechRecError === 'unsupported'
                        ? 'ບລາວເຊີນີ້ບໍ່ຮອງຮັບລະບົບຟັງສຽງຟຣີ — ແນະນຳໃຊ້ Chrome ຫຼື Microsoft Edge ໃນແທັບໃໝ່ ຫຼື ພິມສັ່ງລຸ່ມນີ້ (ລະບົບຍັງອອກສຽງຕອບໃຫ້ຟັງໄດ້).'
                        : 'ສາມາດກົດ "ເປີດໄມ" ແລ້ວເວົ້າສັ່ງຂ້າມໂຕະ ຫຼື ຖາມຍອດຂາຍໄດ້ເລີຍ (ຫາກຢູ່ໃນ AI Studio Preview ແລ້ວໄມບໍ່ຕອບ ໃຫ້ກົດ "ເປີດລົມໃນແທັບໃໝ່").'}
                  </div>
                  <div className="pl-6 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const sample = `ສະບາຍດີ! ຂ້ອຍຊື່ ${prefs.assistantName} ພ້ອມຮັບອໍເດີ້ແລ້ວ.`;
                        appendTurn('assistant', sample);
                        void speakViaHttpTts(sample);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white font-bold text-[11px] cursor-pointer hover:bg-[#114224]"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>ທົດສອບສຽງອອກ</span>
                    </button>
                    <a
                      href={openHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-[#14532D] font-bold text-[11px] hover:bg-emerald-100"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>ເປີດລົມໃນແທັບໃໝ່</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Microphone Permission / Diagnostic Banner if blocked */}
              {micError && (
                <div className="p-3 bg-rose-50 border-b border-rose-200 text-rose-900 text-xs space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="font-semibold leading-snug">{micError.message}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void startListening()}
                      className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white font-bold text-[11px] cursor-pointer hover:bg-[#114224]"
                    >
                      ລອງເປີດໄມອີກຄັ້ງ
                    </button>
                    {micError.blockedByPolicy && (
                      <a
                        href={openHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-bold text-[11px] hover:bg-rose-100"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>ເປີດໃນແທັບໃໝ່</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Quick Rename & Voice Setup Popover inside drawer */}
              {quickSetupOpen && (
                <div className="p-3 bg-white border-b border-[#E5DFD3] space-y-2.5 text-xs">
                  <div className="font-bold text-[#14532D] flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>ຕັ້ງຊື່ເອີ້ນ &amp; ສຽງເວົ້າດ່ວນ (ບໍ່ກະທົບຕັ້ງຄ່າລະບົບ)</span>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="ຊື່ຜູ້ຊ່ວຍ ເຊັ່ນ ເຄົາເຕີ້, ຄົນຫຼໍ່..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold bg-[#FAF7F2]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void persistPrefs({ assistantName: draftName.trim() || 'ເຄົາເຕີ້' })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white font-bold cursor-pointer"
                    >
                      ບັນທຶກ
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {['ເຄົາເຕີ້', 'ຄົນຫຼໍ່', 'ຄົນງາມ'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => void persistPrefs({ assistantName: preset })}
                        className={`px-2 py-1 rounded-lg border font-semibold cursor-pointer ${
                          prefs.assistantName === preset
                            ? 'bg-[#14532D] text-white border-[#14532D]'
                            : 'bg-[#FAF7F2] text-[#1A241E] border-[#E5DFD3]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void persistPrefs({
                          voiceGender: 'female',
                          voiceName: prefs.voiceName === 'Kore' ? 'Kore' : 'Zephyr',
                        })
                      }
                      className={`py-1.5 rounded-lg border font-bold cursor-pointer ${
                        prefs.voiceGender === 'female'
                          ? 'bg-emerald-50 border-[#14532D] text-[#14532D]'
                          : 'bg-white border-[#E5DFD3] text-[#5C665E]'
                      }`}
                    >
                      👩 ສຽງຍິງ
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void persistPrefs({
                          voiceGender: 'male',
                          voiceName:
                            prefs.voiceName === 'Charon' || prefs.voiceName === 'Fenrir'
                              ? prefs.voiceName
                              : 'Puck',
                        })
                      }
                      className={`py-1.5 rounded-lg border font-bold cursor-pointer ${
                        prefs.voiceGender === 'male'
                          ? 'bg-emerald-50 border-[#14532D] text-[#14532D]'
                          : 'bg-white border-[#E5DFD3] text-[#5C665E]'
                      }`}
                    >
                      👨 ສຽງຊາຍ
                    </button>
                  </div>
                  <select
                    value={prefs.voiceName}
                    onChange={(e) => {
                      const chosen = VOICE_OPTIONS.find((v) => v.id === e.target.value);
                      if (chosen) {
                        void persistPrefs({ voiceName: chosen.id, voiceGender: chosen.gender });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white font-semibold"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.labelLo}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
                    <span className="text-[11px] font-semibold text-[#5C665E]">
                      ໂໝດປະຢັດໂຄຕ້າຟຣີ (ໃຊ້ Local + VAD ແທນ Live ຕະຫຼອດເວລາ)
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs.quotaSaverMode)}
                      onChange={(e) => void persistPrefs({ quotaSaverMode: e.target.checked })}
                      className="accent-[#14532D]"
                    />
                  </label>
                </div>
              )}

              {/* Mic distance + Audio meter */}
              <div className="px-3 py-2 bg-white/90 border-b border-[#E5DFD3] flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-[#5C665E]">ໄລຍະໄມ:</span>
                  {(['close', 'medium', 'far'] as MicDistance[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => void persistPrefs({ micDistance: d })}
                      className={`px-2 py-0.5 rounded-md border font-bold cursor-pointer ${
                        prefs.micDistance === d
                          ? 'bg-[#14532D] text-white border-[#14532D]'
                          : 'bg-[#FAF7F2] text-[#5C665E] border-[#E5DFD3]'
                      }`}
                    >
                      {MIC_DISTANCE_PRESETS[d].labelLo}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const sample = `ສະບາຍດີ! ຂ້ອຍຊື່ ${prefs.assistantName} ໄດ້ຍິນຊັດເຈນແລ້ວ.`;
                      appendTurn('assistant', sample);
                      void speakViaHttpTts(sample);
                    }}
                    className="px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-[#14532D] font-bold text-[10px] hover:bg-emerald-100 cursor-pointer"
                    title="ທົດສອບສຽງອອກລຳໂພງ"
                  >
                    🔊 ທົດສອບ
                  </button>
                  <div className="w-14 h-1.5 rounded-full bg-stone-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-75"
                      style={{ width: `${Math.round(micLevel * 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* 20s Cooldown notice banner */}
              {mode === 'cooldown' && (
                <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-between">
                  <span>⏳ ໂຄຕ້າ AI ຟຣີເຕັມຊົ່ວຄາວ — ພັກ {cooldownSec} ວິນາທີ</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-200">Local ຍັງໃຊ້ໄດ້</span>
                </div>
              )}

              {/* Standby / Sleep Wake Bar */}
              {mode === 'sleep' && (
                <div className="px-3 py-2 bg-slate-900 text-white text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Moon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    <span className="truncate">
                      ເວົ້າ "{prefs.assistantName}" ເພື່ອປຸກ ຫຼື ກົດປຸ່ມ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => wakeFromSleep()}
                    className="px-2.5 py-1 rounded-lg bg-amber-400 text-[#14532D] font-extrabold shrink-0 flex items-center gap-1 cursor-pointer"
                  >
                    <Zap className="w-3 h-3" />
                    <span>ປຸກດຽວນີ້</span>
                  </button>
                </div>
              )}

              {/* Conversation Turns */}
              <div ref={chatScrollRef} className="max-h-64 overflow-y-auto p-3 space-y-2 text-xs">
                {turns.map((t) => (
                  <div
                    key={t.id}
                    className={`flex flex-col ${t.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3 py-2 leading-relaxed shadow-xs ${
                        t.role === 'user'
                          ? 'bg-[#14532D] text-white rounded-br-sm'
                          : t.blocked
                            ? 'bg-rose-50 text-rose-900 border border-rose-300 rounded-bl-sm'
                            : t.role === 'system'
                              ? 'bg-emerald-50 text-[#14532D] border border-emerald-200 rounded-bl-sm'
                              : 'bg-white text-[#1A241E] border border-[#E5DFD3] rounded-bl-sm'
                      }`}
                    >
                      {t.actionBadge && (
                        <div className="text-[10px] font-bold mb-0.5 flex items-center gap-1 opacity-85">
                          {t.blocked && <Lock className="w-3 h-3" />}
                          <span>{t.actionBadge}</span>
                        </div>
                      )}
                      <div>{t.text}</div>
                    </div>
                  </div>
                ))}
                {liveTranscript && (
                  <div className="text-right text-[11px] italic text-[#5C665E]">
                    ... {liveTranscript}
                  </div>
                )}
              </div>

              {/* Text input & quick command box */}
              <form
                onSubmit={handleSubmitText}
                className="p-2.5 bg-white border-t border-[#E5DFD3] flex gap-1.5"
              >
                <input
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={`ພິມ ຫຼື ເວົ້າກັບ ${prefs.assistantName}...`}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-medium focus:outline-none focus:border-[#14532D]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-[#14532D] text-white font-bold text-xs flex items-center gap-1 hover:bg-[#114224] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </>,
          document.body
        )}
    </VoiceAssistantContext.Provider>
  );
};

/**
 * Compact header button placed right beside OrderAlertCenter in the very top bar
 * on both HomeLauncherView and LayoutShell.
 */
export const VoiceHeaderButton: React.FC = () => {
  const ctx = useContext(VoiceAssistantContext);
  if (!ctx) return null;

  const {
    prefs,
    mode,
    expanded,
    setExpanded,
    cooldownSec,
    isTranscribing,
    micLevel,
    micError,
    startListening,
    stopListening,
    wakeFromSleep,
  } = ctx;

  const meta = (() => {
    if (micError && mode === 'off') {
      return {
        label: 'ໄມຕິດຂັດ',
        cls: 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100',
        dividerCls: 'border-rose-200',
        dotCls: 'bg-rose-500',
      };
    }
    if (mode === 'cooldown') {
      return {
        label: `ພັກ ${cooldownSec}s`,
        cls: 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100',
        dividerCls: 'border-amber-200',
        dotCls: 'bg-amber-500 animate-pulse',
      };
    }
    if (mode === 'sleep') {
      return {
        label: 'ໂໝດພັກ',
        cls: 'border-slate-500 bg-slate-800 text-white hover:bg-slate-700',
        dividerCls: 'border-slate-600',
        dotCls: 'bg-indigo-400',
      };
    }
    if (mode === 'speaking') {
      return {
        label: 'ກຳລັງຕອບ',
        cls: 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700',
        dividerCls: 'border-emerald-500',
        dotCls: 'bg-white animate-ping',
      };
    }
    if (mode === 'listening') {
      return {
        label: isTranscribing ? 'ຖອດສຽງ...' : 'ກຳລັງຟັງ',
        cls: 'border-[#14532D] bg-[#14532D] text-white hover:bg-[#114224]',
        dividerCls: 'border-emerald-700',
        dotCls: micLevel > 0.08 ? 'bg-amber-300 scale-125' : 'bg-emerald-300 animate-pulse',
      };
    }
    return {
      label: 'ກົດລົມ',
      cls: 'border-emerald-300 bg-emerald-50 text-[#14532D] hover:bg-emerald-100',
      dividerCls: 'border-emerald-200',
      dotCls: 'bg-stone-400',
    };
  })();

  const handleMicClick = () => {
    if (mode === 'off') {
      void startListening();
    } else if (mode === 'sleep') {
      wakeFromSleep();
    } else {
      stopListening();
    }
  };

  return (
    <div
      className={`inline-flex items-stretch rounded-lg border text-xs font-bold transition shrink-0 overflow-hidden ${meta.cls}`}
    >
      <button
        type="button"
        onClick={handleMicClick}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 cursor-pointer whitespace-nowrap"
        title={
          mode === 'off'
            ? `ກົດເພື່ອເປີດໄມລົມກັບ "${prefs.assistantName}"`
            : mode === 'sleep'
              ? `ກົດເພື່ອປຸກ "${prefs.assistantName}"`
              : 'ກົດເພື່ອປິດໄມ'
        }
        aria-label={mode === 'off' ? 'Start voice talk' : 'Stop voice talk'}
      >
        {isTranscribing ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : mode === 'off' ? (
          <MicOff className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Mic className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={`w-1.5 h-1.5 rounded-full transition-transform shrink-0 ${meta.dotCls}`} />
        <span className="hidden sm:inline">{meta.label}</span>
      </button>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={`inline-flex items-center justify-center px-1.5 py-1.5 border-l cursor-pointer hover:bg-black/5 ${meta.dividerCls}`}
        title={`ເປີດ/ປິດໜ້າຈໍລົມກັບ ${prefs.assistantName}`}
        aria-label="Toggle voice drawer"
      >
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        )}
      </button>
    </div>
  );
};

// Backwards-compatible named export
export const VoiceCounterAssistant = VoiceAssistantProvider;
