import { useEffect, useState } from 'react';
import { BusinessSettings } from '../types/cafe';
import { firebaseConfig } from '../lib/firebase';

export const PUBLIC_SHARE_URL_STORAGE_KEY = 'sabaidee_lody_public_share_url';

export interface LanInterfaceInfo {
  name: string;
  address: string;
  url: string;
  virtual?: boolean;
  usb?: boolean;
}

export function isLoopbackHostname(hostname: string): boolean {
  const h = (hostname || '').trim().toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

export function isPrivateLanHostname(hostname: string): boolean {
  const h = (hostname || '').trim().toLowerCase();
  return /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(h);
}

export function isDevPreviewOrigin(origin: string): boolean {
  return /^https?:\/\/ais-dev-/i.test((origin || '').trim());
}

export function isAiStudioPreOrigin(origin: string): boolean {
  return /^https:\/\/ais-pre-/i.test((origin || '').trim());
}

export function isPublicShareableOrigin(origin: string): boolean {
  const trimmed = (origin || '').trim();
  if (!/^https:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (isLoopbackHostname(parsed.hostname) || isPrivateLanHostname(parsed.hostname)) {
      return false;
    }
    if (/^ais-dev-/i.test(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeOriginInput(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export function getSavedPublicShareOrigin(settings?: BusinessSettings | null): string {
  const fromSettings = settings?.printerConfig?.publicShareUrl;
  if (fromSettings && /^https?:\/\//i.test(fromSettings.trim())) {
    const normalized = normalizeOriginInput(fromSettings);
    if (isPublicShareableOrigin(normalized)) return normalized;
  }
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(PUBLIC_SHARE_URL_STORAGE_KEY);
      if (saved && /^https?:\/\//i.test(saved.trim())) {
        const normalized = normalizeOriginInput(saved);
        if (isPublicShareableOrigin(normalized)) return normalized;
      }
    } catch {
      // ignore storage error
    }
  }
  return '';
}

export function saveLocalPublicShareOrigin(rawUrl: string): string {
  const normalized = normalizeOriginInput(rawUrl);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(PUBLIC_SHARE_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(PUBLIC_SHARE_URL_STORAGE_KEY);
      }
    } catch {
      // ignore storage error
    }
  }
  return normalized;
}

const originReachCache = new Map<string, boolean>();

/**
 * Checks whether an origin actually serves this app publicly (200 OK image)
 * without CORS restrictions, returning false on 404/403/auth-redirect.
 */
export function probeOriginReachable(origin: string, timeoutMs = 2500): Promise<boolean> {
  const clean = normalizeOriginInput(origin);
  if (!clean || typeof window === 'undefined') return Promise.resolve(false);
  if (originReachCache.has(clean)) {
    return Promise.resolve(Boolean(originReachCache.get(clean)));
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      originReachCache.set(clean, ok);
      resolve(ok);
    };

    const img = new Image();
    const timer = window.setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      finish(false);
    }, timeoutMs);

    img.onload = () => {
      window.clearTimeout(timer);
      finish(true);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(false);
    };
    img.src = `${clean}/icon-192.png?_probe=${Date.now()}`;
  });
}

export function useVerifiedPublicOrigin(
  settings?: BusinessSettings | null,
  enabled = true
): {
  verifiedPublicOrigin: string;
  probingPublic: boolean;
} {
  const saved = getSavedPublicShareOrigin(settings);
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
  const pairedPreOrigin = /^https:\/\/ais-dev-/i.test(currentOrigin)
    ? currentOrigin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-')
    : '';
  const firebaseHostingOrigin = firebaseConfig?.projectId
    ? `https://${firebaseConfig.projectId}.web.app`
    : '';

  const [verifiedPublicOrigin, setVerifiedPublicOrigin] = useState<string>(() => {
    if (isPublicShareableOrigin(currentOrigin)) {
      return currentOrigin;
    }
    if (saved && isAiStudioPreOrigin(saved)) {
      return saved;
    }
    return '';
  });
  const [probingPublic, setProbingPublic] = useState(false);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    let active = true;

    const candidates: string[] = [];
    if (isPublicShareableOrigin(currentOrigin)) candidates.push(currentOrigin);
    if (firebaseHostingOrigin && !candidates.includes(firebaseHostingOrigin)) {
      candidates.push(firebaseHostingOrigin);
    }
    if (saved && !isAiStudioPreOrigin(saved) && !candidates.includes(saved)) {
      candidates.push(saved);
    }

    setProbingPublic(true);
    void (async () => {
      for (const candidate of candidates) {
        const ok = await probeOriginReachable(candidate);
        if (!active) return;
        if (ok) {
          setVerifiedPublicOrigin(candidate);
          setProbingPublic(false);
          return;
        }
      }
      if (!active) return;
      // AI Studio ais-pre-* origins use a top-level cookie-check redirect that blocks cross-origin <img> probes,
      // so trust saved/paired ais-pre origins when no direct web.app/custom origin is live.
      if (saved && isAiStudioPreOrigin(saved)) {
        setVerifiedPublicOrigin(saved);
      } else if (pairedPreOrigin && isAiStudioPreOrigin(pairedPreOrigin) && saved === pairedPreOrigin) {
        setVerifiedPublicOrigin(pairedPreOrigin);
      } else {
        setVerifiedPublicOrigin('');
      }
      setProbingPublic(false);
    })();

    return () => {
      active = false;
    };
  }, [enabled, currentOrigin, saved, firebaseHostingOrigin, pairedPreOrigin]);

  return { verifiedPublicOrigin, probingPublic };
}

export async function fetchLocalLanHealth(): Promise<{
  isLocalServer: boolean;
  lanUrls: string[];
  lanInterfaces: LanInterfaceInfo[];
}> {
  if (typeof window === 'undefined') {
    return { isLocalServer: false, lanUrls: [], lanInterfaces: [] };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1800);
  try {
    const res = await fetch('/healthz', {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { isLocalServer: false, lanUrls: [], lanInterfaces: [] };
    }
    const data = (await res.json()) as {
      app?: string;
      lanUrls?: unknown;
      lanInterfaces?: unknown;
    };
    const interfaces: LanInterfaceInfo[] = Array.isArray(data?.lanInterfaces)
      ? data.lanInterfaces.filter(
          (x): x is LanInterfaceInfo =>
            Boolean(x && typeof x === 'object' && typeof (x as LanInterfaceInfo).url === 'string')
        )
      : [];
    const nonVirtual = interfaces.filter((i) => !i.virtual).map((i) => i.url);
    const rawUrls = Array.isArray(data?.lanUrls)
      ? data.lanUrls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u))
      : [];
    const merged = Array.from(new Set([...nonVirtual, ...rawUrls]));
    return {
      isLocalServer: data?.app === 'SabaideeLodyCafeShop' || merged.length > 0,
      lanUrls: merged,
      lanInterfaces: interfaces,
    };
  } catch {
    return { isLocalServer: false, lanUrls: [], lanInterfaces: [] };
  } finally {
    window.clearTimeout(timer);
  }
}

export function useLocalLanInfo(enabled = true) {
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [lanInterfaces, setLanInterfaces] = useState<LanInterfaceInfo[]>([]);
  const [isLocalServer, setIsLocalServer] = useState(false);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const isLocalHost =
      isLoopbackHostname(window.location.hostname) || isPrivateLanHostname(window.location.hostname);
    if (!isLocalHost) return;

    let active = true;
    void fetchLocalLanHealth().then((info) => {
      if (!active) return;
      setIsLocalServer(info.isLocalServer);
      setLanUrls(info.lanUrls);
      setLanInterfaces(info.lanInterfaces);
    });
    return () => {
      active = false;
    };
  }, [enabled]);

  return { isLocalServer, lanUrls, lanInterfaces };
}

export function resolveLocalScreenBaseOrigin(
  settings?: BusinessSettings | null,
  verifiedPublicOrigin = ''
): string {
  if (typeof window === 'undefined') return '';
  const currentOrigin = window.location.origin.replace(/\/+$/, '');
  if (!isDevPreviewOrigin(currentOrigin)) {
    return currentOrigin;
  }
  const savedPublic = getSavedPublicShareOrigin(settings);
  const pairedPre = currentOrigin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-');
  return verifiedPublicOrigin || savedPublic || pairedPre;
}

export function resolveShareOrigin(options: {
  mode?: 'auto' | 'lan' | 'online';
  settings?: BusinessSettings | null;
  lanUrls?: string[];
  preferredLanUrl?: string;
  verifiedPublicOrigin?: string;
}): string {
  const {
    mode = 'auto',
    settings,
    lanUrls = [],
    preferredLanUrl,
    verifiedPublicOrigin = '',
  } = options;
  if (typeof window === 'undefined') return '';

  const currentOrigin = window.location.origin.replace(/\/+$/, '');
  const currentHost = window.location.hostname;
  const isLoopback = isLoopbackHostname(currentHost);
  const isPrivateLan = isPrivateLanHostname(currentHost);
  const savedPublic = getSavedPublicShareOrigin(settings);
  const pairedPreOrigin = isDevPreviewOrigin(currentOrigin)
    ? currentOrigin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-')
    : '';
  const publicCandidate = verifiedPublicOrigin || savedPublic || pairedPreOrigin;

  const lanCandidate =
    (preferredLanUrl && /^https?:\/\//i.test(preferredLanUrl) ? preferredLanUrl : '') ||
    lanUrls[0] ||
    (isPrivateLan ? currentOrigin : '');

  if (mode === 'lan') {
    if (lanCandidate) return lanCandidate;
    if (isDevPreviewOrigin(currentOrigin) && publicCandidate) {
      return publicCandidate;
    }
    return currentOrigin;
  }

  if (mode === 'online') {
    if (publicCandidate) return publicCandidate;
    if (isPublicShareableOrigin(currentOrigin)) return currentOrigin;
    return currentOrigin;
  }

  // 'auto':
  // - If running on a real public HTTPS origin, use it directly.
  // - If a verified public HTTPS origin exists (e.g. published app), prefer it so BOTH Wi-Fi and 4G/5G work.
  // - On local server without public URL, prefer LAN Wi-Fi / USB IP over localhost.
  // - On dev preview, prefer paired ais-pre / public origin so popups & QR never bounce to Google AI Studio login.
  if (verifiedPublicOrigin) return verifiedPublicOrigin;
  if (isDevPreviewOrigin(currentOrigin)) {
    return publicCandidate || currentOrigin;
  }
  if (isLoopback) {
    return lanCandidate || savedPublic || currentOrigin;
  }
  return currentOrigin;
}
