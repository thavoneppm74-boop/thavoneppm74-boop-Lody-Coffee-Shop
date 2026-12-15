import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCheck,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  CreditCard,
  ExternalLink,
  Eye,
  Flame,
  Hand,
  Maximize2,
  Minimize2,
  Monitor,
  Phone,
  QrCode,
  Tv,
  User,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { KitchenTicket, StationType } from '../types/cafe';
import { STATION_LABELS, tr } from '../constants/i18n';
import { formatTimeHHMM, timestampToMs } from '../utils/csvHelper';
import {
  attachAutoAudioUnlock,
  isAudioReady,
  loadSoundPrefs,
  playNewOrderChime,
  subscribeAudioReady,
  unlockAudioContext,
} from '../utils/soundAlerts';
import { resolveLocalScreenBaseOrigin, useVerifiedPublicOrigin } from '../utils/shareLinks';
import {
  CustomerDisplayLauncherModal,
  DisplayScreenPreset,
} from './CustomerDisplayLauncherModal';
import { DraggableModal } from './DraggableModal';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';

const STATUS_ORDER: Record<KitchenTicket['status'], number> = {
  pending: 0,
  preparing: 1,
  ready: 2,
  served: 3,
};

const STATUS_META: Record<
  KitchenTicket['status'],
  { labelLo: string; labelEn: string; border: string; header: string; badge: string }
> = {
  pending: {
    labelLo: 'ລໍຖ້າຮັບ',
    labelEn: 'Pending',
    border: 'border-[#B45309]',
    header: 'bg-amber-50 text-[#B45309]',
    badge: 'bg-white/90 text-[#B45309] border-amber-300',
  },
  preparing: {
    labelLo: 'ກຳລັງດຳເນີນ',
    labelEn: 'Preparing',
    border: 'border-[#14532D]',
    header: 'bg-emerald-50 text-[#14532D]',
    badge: 'bg-white/90 text-[#14532D] border-emerald-300',
  },
  ready: {
    labelLo: 'ແລ້ວພ້ອມເສີບ',
    labelEn: 'Ready to Serve',
    border: 'border-sky-600',
    header: 'bg-sky-50 text-sky-800',
    badge: 'bg-white/90 text-sky-800 border-sky-300',
  },
  served: {
    labelLo: 'ເສີບແລ້ວ ✓',
    labelEn: 'Served ✓',
    border: 'border-[#E5DFD3] opacity-75',
    header: 'bg-[#FAF7F2] text-[#5C665E]',
    badge: 'bg-emerald-50 text-[#14532D] border-emerald-200',
  },
};

interface Props {
  onOpenOrderInPos?: (orderId: string) => void;
  initialStation?: 'all' | StationType;
  initialKiosk?: boolean;
  initialDisplayOnly?: boolean;
  enterSignal?: number;
  highlightTicketId?: string | null;
  onClearHighlightTicket?: () => void;
  onExitKiosk?: () => void;
}

export const KdsView: React.FC<Props> = ({
  onOpenOrderInPos,
  initialStation = 'all',
  initialKiosk = false,
  initialDisplayOnly = false,
  enterSignal,
  highlightTicketId,
  onClearHighlightTicket,
  onExitKiosk,
}) => {
  const {
    language,
    settings,
    branches,
    activeBranchId,
    setActiveBranchId,
    kitchenTickets,
    orders,
    onlineOrders,
    tables,
    recipes,
    products,
    hasPermission,
    updateKitchenTicketStatus,
  } = useCafe();

  const [stationFilter, setStationFilter] = useState<'all' | StationType>(initialStation);
  const [showServed, setShowServed] = useState(false);
  const [kioskMode, setKioskMode] = useState<boolean>(initialKiosk);
  const [displayOnly, setDisplayOnly] = useState<boolean>(initialDisplayOnly);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isAudioReady());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [guideProductId, setGuideProductId] = useState<string | null>(null);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const seenPendingIdsRef = useRef<Set<string> | null>(null);
  const kdsArmedRef = useRef<boolean>(false);
  const kdsBranchRef = useRef<string>('');
  const pendingKdsChimeAtRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const kioskModeRef = useRef(kioskMode);
  kioskModeRef.current = kioskMode;
  const { verifiedPublicOrigin } = useVerifiedPublicOrigin(settings, !kioskMode);

  useEffect(() => {
    const replayIfPending = () => {
      const ts = pendingKdsChimeAtRef.current;
      if (ts && Date.now() - ts < 300000 && soundEnabledRef.current && kioskModeRef.current) {
        pendingKdsChimeAtRef.current = null;
        const vol = loadSoundPrefs().volume;
        void playNewOrderChime(Math.max(0.85, vol));
      }
    };
    const unsubUnlock = attachAutoAudioUnlock(() => {
      setAudioUnlocked(true);
      replayIfPending();
    });
    const unsubReady = subscribeAudioReady((ready) => {
      setAudioUnlocked(ready);
      if (ready) replayIfPending();
    });
    return () => {
      unsubUnlock();
      unsubReady();
    };
  }, []);

  useEffect(() => {
    setStationFilter(initialStation);
  }, [initialStation]);

  useEffect(() => {
    if (enterSignal && enterSignal > 0) {
      setStationFilter('all');
    }
  }, [enterSignal]);

  useEffect(() => {
    if (!highlightTicketId) return;
    setStationFilter('all');
    const target = kitchenTickets.find((t) => t.id === highlightTicketId);
    if (target && target.status === 'served') {
      setShowServed(true);
    }
    setHighlightedId(highlightTicketId);
    onClearHighlightTicket?.();
    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector(`[data-kds-ticket-id="${highlightTicketId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    const clearTimer = window.setTimeout(() => {
      setHighlightedId((cur) => (cur === highlightTicketId ? null : cur));
    }, 3500);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightTicketId, kitchenTickets, onClearHighlightTicket]);

  useEffect(() => {
    setKioskMode(initialKiosk);
  }, [initialKiosk]);

  useEffect(() => {
    setDisplayOnly(initialDisplayOnly);
  }, [initialDisplayOnly]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const activeBranches = useMemo(
    () => branches.filter((b) => b.isActive !== false),
    [branches]
  );

  const branchTickets = useMemo(
    () => kitchenTickets.filter((t) => t.branchId === activeBranchId),
    [kitchenTickets, activeBranchId]
  );

  // Arm KDS chime baseline per branch so initial Firestore hydration does not spam sounds
  useEffect(() => {
    if (!activeBranchId) return;
    if (kdsBranchRef.current !== activeBranchId) {
      kdsBranchRef.current = activeBranchId;
      kdsArmedRef.current = false;
      seenPendingIdsRef.current = null;
      const timer = window.setTimeout(() => {
        kdsArmedRef.current = true;
      }, 800);
      return () => window.clearTimeout(timer);
    }
  }, [activeBranchId]);

  // New-ticket audio chime for dedicated KDS screen / kiosk
  useEffect(() => {
    const relevantPending = branchTickets.filter(
      (t) =>
        t.status === 'pending' &&
        (stationFilter === 'all' ? true : t.station === stationFilter)
    );
    const nextIds = new Set(relevantPending.map((t) => t.id));
    if (!kdsArmedRef.current || seenPendingIdsRef.current === null) {
      seenPendingIdsRef.current = nextIds;
      return;
    }
    let hasNew = false;
    for (const id of nextIds) {
      if (!seenPendingIdsRef.current.has(id)) {
        hasNew = true;
        break;
      }
    }
    seenPendingIdsRef.current = nextIds;
    if (hasNew && soundEnabled && kioskMode) {
      const vol = loadSoundPrefs().volume;
      void playNewOrderChime(Math.max(0.85, vol)).then((ok) => {
        if (ok) {
          setAudioUnlocked(true);
        } else {
          pendingKdsChimeAtRef.current = Date.now();
        }
      });
    }
  }, [branchTickets, stationFilter, soundEnabled, kioskMode]);

  const stationCounts = useMemo(() => {
    const active = branchTickets.filter((t) => t.status !== 'served');
    return {
      all: active.length,
      bar: active.filter((t) => t.station === 'bar').length,
      kitchen: active.filter((t) => t.station === 'kitchen').length,
      dessert: active.filter((t) => t.station === 'dessert').length,
    };
  }, [branchTickets]);

  const stageCounts = useMemo(() => {
    const scoped =
      stationFilter === 'all'
        ? branchTickets
        : branchTickets.filter((t) => t.station === stationFilter);
    return {
      pending: scoped.filter((t) => t.status === 'pending').length,
      preparing: scoped.filter((t) => t.status === 'preparing').length,
      ready: scoped.filter((t) => t.status === 'ready').length,
      served: scoped.filter((t) => t.status === 'served').length,
    };
  }, [branchTickets, stationFilter]);

  // Strict FIFO queue index (#1, #2, #3...) across active tickets in the visible station
  const fifoRankById = useMemo(() => {
    const activeScoped = branchTickets
      .filter((t) => t.status !== 'served')
      .filter((t) => (stationFilter === 'all' ? true : t.station === stationFilter))
      .slice()
      .sort((a, b) => timestampToMs(a.createdAt) - timestampToMs(b.createdAt));
    const map = new Map<string, number>();
    activeScoped.forEach((t, idx) => map.set(t.id, idx + 1));
    return map;
  }, [branchTickets, stationFilter]);

  const visibleTickets = useMemo(() => {
    return branchTickets
      .filter((t) => (stationFilter === 'all' ? true : t.station === stationFilter))
      .filter((t) => (showServed ? true : t.status !== 'served'))
      .slice()
      .sort((a, b) => {
        if (displayOnly) {
          // Display-only TV monitor keeps strict chronological FIFO order (#1, #2, #3...) for active tickets
          const aServed = a.status === 'served' ? 1 : 0;
          const bServed = b.status === 'served' ? 1 : 0;
          if (aServed !== bServed) return aServed - bServed;
          const aMs = timestampToMs(a.createdAt);
          const bMs = timestampToMs(b.createdAt);
          return aServed ? bMs - aMs : aMs - bMs;
        }
        const diff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
        if (diff !== 0) return diff;
        const aMs = timestampToMs(a.createdAt);
        const bMs = timestampToMs(b.createdAt);
        return a.status === 'served' ? bMs - aMs : aMs - bMs;
      });
  }, [branchTickets, stationFilter, showServed, displayOnly]);

  const activeGuide = useMemo(
    () => (guideProductId ? recipes.find((r) => r.productId === guideProductId) : null),
    [guideProductId, recipes]
  );
  const activeGuideProduct = useMemo(
    () => (guideProductId ? products.find((p) => p.id === guideProductId) : null),
    [guideProductId, products]
  );

  const canJumpToPos = Boolean(
    !displayOnly && !kioskMode && onOpenOrderInPos && hasPermission('pos', 'view')
  );

  const handleOpenTicketInPos = async (ticket: KitchenTicket) => {
    if (!canJumpToPos || !ticket.orderId || !onOpenOrderInPos) return;
    setBusyId(ticket.id);
    try {
      if (ticket.status === 'ready') {
        await updateKitchenTicketStatus(ticket.id, 'served');
      }
      onOpenOrderInPos(ticket.orderId);
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvanceStatus = async (ticketId: string, nextStatus: KitchenTicket['status']) => {
    if (displayOnly) return;
    const clickedTicket = branchTickets.find((t) => t.id === ticketId);
    setBusyId(ticketId);
    try {
      await updateKitchenTicketStatus(ticketId, nextStatus);
      if (
        !kioskMode &&
        nextStatus === 'served' &&
        clickedTicket?.orderId &&
        onOpenOrderInPos &&
        hasPermission('pos', 'view')
      ) {
        const siblingsIncomplete = branchTickets.some(
          (t) =>
            t.id !== ticketId &&
            t.orderId === clickedTicket.orderId &&
            (t.status === 'pending' || t.status === 'preparing')
        );
        if (!siblingsIncomplete) {
          onOpenOrderInPos(clickedTicket.orderId);
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const toggleBrowserFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const handleEnterKiosk = async () => {
    void unlockAudioContext(true);
    setKioskMode(true);
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Optional fullscreen
    }
  };

  const handleLeaveKiosk = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen exit error
    }
    if (onExitKiosk) {
      onExitKiosk();
    } else {
      setKioskMode(false);
    }
  };

  const shopName =
    (language === 'lo' ? settings?.businessNameLo : settings?.businessName) ||
    'Lody Coffee Shop';
  const currentBranch = activeBranches.find((b) => b.id === activeBranchId) || activeBranches[0];
  const clockStr = new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const stationUrl = (st: 'all' | StationType, tvOnly = false) => {
    const base = resolveLocalScreenBaseOrigin(settings, verifiedPublicOrigin);
    return `${base}/?view=kds&kiosk=1&station=${st}${tvOnly ? '&displayOnly=1' : ''}${
      activeBranchId ? `&branch=${encodeURIComponent(activeBranchId)}` : ''
    }`;
  };

  const launchStationWindow = async (st: 'all' | StationType, tvOnly = false) => {
    const url = stationUrl(st, tvOnly);
    const screenEx = window.screen as Screen & {
      availLeft?: number;
      availTop?: number;
      isExtended?: boolean;
    };
    let left = Math.max(0, (screenEx.availLeft || 0) + (screenEx.availWidth || 1280));
    let top = screenEx.availTop || 0;
    let width = Math.max(1024, screenEx.availWidth || 1280);
    let height = Math.max(720, screenEx.availHeight || 720);
    let foundSecond = false;

    try {
      const winWithScreens = window as unknown as {
        getScreenDetails?: () => Promise<{
          screens?: Array<{
            availLeft: number;
            availTop: number;
            availWidth: number;
            availHeight: number;
            isPrimary?: boolean;
          }>;
        }>;
      };
      if (typeof winWithScreens.getScreenDetails === 'function') {
        const details = await winWithScreens.getScreenDetails();
        const screens = Array.isArray(details?.screens) ? details.screens : [];
        const secondary = screens.find((s) => !s.isPrimary) || screens[1];
        if (secondary) {
          foundSecond = true;
          left = secondary.availLeft;
          top = secondary.availTop;
          width = secondary.availWidth;
          height = secondary.availHeight;
        }
      }
    } catch {
      // Optional multi-screen permission
    }

    if (!foundSecond && !screenEx.isExtended) {
      left = Math.max(40, (screenEx.availLeft || 0) + 60);
      top = Math.max(40, (screenEx.availTop || 0) + 40);
      width = Math.min(1280, screenEx.availWidth || 1200);
      height = Math.min(800, screenEx.availHeight || 760);
    }

    const features = [
      'popup=yes',
      'menubar=no',
      'toolbar=no',
      'location=no',
      'status=no',
      'resizable=yes',
      'scrollbars=yes',
      `left=${Math.round(left)}`,
      `top=${Math.round(top)}`,
      `width=${Math.round(width)}`,
      `height=${Math.round(height)}`,
    ].join(',');

    const win = window.open(url, `lody_kds_${st}${tvOnly ? '_tv' : ''}`, features);
    if (win) {
      try {
        win.moveTo(Math.round(left), Math.round(top));
        win.resizeTo(Math.round(width), Math.round(height));
        win.focus();
      } catch {
        // Ignore cross-origin moveTo restrictions
      }
    }
  };

  return (
    <div
      className={
        kioskMode
          ? 'min-h-screen bg-[#FAF7F2] text-[#1A241E] flex flex-col'
          : 'space-y-4'
      }
    >
      {/* Dedicated Kiosk Top Header when in Fullscreen Kiosk Mode */}
      {kioskMode && (
        <header className="bg-white border-b border-[#E5DFD3] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0">
              {stationFilter === 'bar' ? (
                <Coffee className="w-5 h-5" />
              ) : (
                <ChefHat className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display font-bold text-base sm:text-lg text-[#14532D] truncate">
                  {shopName} ·{' '}
                  {stationFilter === 'all'
                    ? tr(language, 'ຈໍ KDS ທຸກສະເຕຊັນ', 'KDS All Stations')
                    : STATION_LABELS[stationFilter][language]}
                </h1>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                    displayOnly
                      ? 'bg-sky-50 border-sky-200 text-sky-800'
                      : 'bg-emerald-50 border-emerald-200 text-[#14532D]'
                  }`}
                >
                  {displayOnly
                    ? tr(language, 'ໂໝດຈໍສະແດງ TV (ເບິ່ງຢ່າງດຽວ)', 'TV Display-Only')
                    : tr(language, 'ໂໝດຈໍສຳຜັດ (ກົດສະຖານະ)', 'Touchscreen Mode')}
                </span>
              </div>
              <div className="text-xs text-[#5C665E]">
                {currentBranch ? (language === 'lo' ? currentBranch.nameLo : currentBranch.name) : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {activeBranches.length > 1 && (
              <select
                value={activeBranchId}
                onChange={(e) => setActiveBranchId(e.target.value)}
                aria-label={tr(language, 'ເລືອກສາຂາ', 'Select Branch')}
                className="px-2.5 py-1.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-bold text-[#1A241E] cursor-pointer"
              >
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {language === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                if (!soundEnabled || !audioUnlocked) {
                  setSoundEnabled(true);
                  void unlockAudioContext(true).then((ok) => {
                    if (ok) {
                      setAudioUnlocked(true);
                      const vol = loadSoundPrefs().volume;
                      void playNewOrderChime(Math.max(0.85, vol));
                    }
                  });
                } else {
                  setSoundEnabled(false);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                !soundEnabled
                  ? 'bg-white border-[#E5DFD3] text-[#6B756D]'
                  : !audioUnlocked
                  ? 'bg-amber-50 border-amber-300 text-[#92400E] animate-pulse'
                  : 'bg-emerald-50 border-emerald-200 text-[#14532D]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {!soundEnabled
                  ? tr(language, 'ປິດສຽງ', 'Muted')
                  : !audioUnlocked
                  ? tr(language, 'ແຕະເປີດສຽງ', 'Tap to Unmute')
                  : tr(language, 'ສຽງແຈ້ງເຕືອນ', 'Sound On')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDisplayOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                displayOnly
                  ? 'bg-sky-700 text-white border-sky-700'
                  : 'bg-[#FAF7F2] text-[#14532D] border-[#E5DFD3] hover:bg-[#EFE9DD]'
              }`}
            >
              {displayOnly ? <Tv className="w-3.5 h-3.5" /> : <Hand className="w-3.5 h-3.5" />}
              <span>
                {displayOnly
                  ? tr(language, 'ສະຫຼັບເປັນຈໍສຳຜັດ', 'Switch to Touch')
                  : tr(language, 'ສະຫຼັບເປັນຈໍ TV', 'TV Display Mode')}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleBrowserFullscreen}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {isFullscreen ? tr(language, 'ຫຍໍ້ຈໍ', 'Exit FS') : tr(language, 'ເຕັມຈໍ', 'Fullscreen')}
              </span>
            </button>

            <span className="font-mono-num text-sm font-bold text-[#14532D] px-2.5 py-1 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
              {clockStr}
            </span>

            <button
              type="button"
              onClick={handleLeaveKiosk}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {tr(language, 'ກັບຄືນລະບົບ', 'Back to App')}
            </button>
          </div>
        </header>
      )}

      <div className={kioskMode ? 'flex-1 p-4 sm:p-6 space-y-4' : 'space-y-4'}>
        {/* Top Kiosk / Touch-vs-TV Controls + Dedicated Station Popouts (above the 4 stage boxes) */}
        {!kioskMode && (
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDisplayOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                    displayOnly
                      ? 'bg-sky-700 text-white border-sky-700'
                      : 'bg-[#FAF7F2] text-[#14532D] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                  }`}
                >
                  {displayOnly ? <Eye className="w-3.5 h-3.5" /> : <Tv className="w-3.5 h-3.5" />}
                  {displayOnly
                    ? tr(language, 'ໂໝດ TV (ເບິ່ງຢ່າງດຽວ)', 'TV Display-Only')
                    : tr(language, 'ໂໝດຈໍສຳຜັດ', 'Touch Mode')}
                </button>

                <button
                  type="button"
                  onClick={handleEnterKiosk}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  {tr(language, 'ເປີດເຕັມຈໍ Kiosk', 'Fullscreen Kiosk')}
                </button>

                <button
                  type="button"
                  onClick={() => void launchStationWindow(stationFilter, displayOnly)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer"
                  title={tr(
                    language,
                    'ເປີດໜ້າຕ່າງໃໝ່ສະເພາະສະເຕຊັນທີ່ເລືອກ ເພື່ອຍ້າຍໄປຈໍຄົວ / ບາ / ຂອງຫວານ (HDMI / USB)',
                    'Open current station in dedicated window for kitchen/bar/dessert screen (HDMI / USB)'
                  )}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {tr(language, 'ແຍກໜ້າຈໍ (HDMI / USB)', 'Pop Out Screen')}
                </button>

                <button
                  type="button"
                  onClick={() => setLauncherOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-bold text-[#14532D] hover:bg-emerald-100 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  {tr(language, 'ຕັ້ງຄ່າຈໍ HDMI / USB / ໄຮ້ສາຍ', 'Screen & QR Setup')}
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C665E] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showServed}
                  onChange={(e) => setShowServed(e.target.checked)}
                  className="rounded border-[#E5DFD3] accent-[#14532D]"
                />
                {tr(language, 'ສະແດງອໍເດີ້ທີ່ເສີບແລ້ວ', 'Show Served Tickets')}
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F0EAE0] text-xs">
              <span className="font-bold text-[#5C665E] inline-flex items-center gap-1">
                <Monitor className="w-3.5 h-3.5 text-[#14532D]" />
                {tr(language, 'ເປີດຈໍແຍກສະເພາະຈຸດ (HDMI / USB / ຈໍ 2):', 'Dedicated Station Windows (HDMI / USB):')}
              </span>
              {(['kitchen', 'bar', 'dessert'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => void launchStationWindow(st, false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] font-bold text-[#14532D] hover:bg-emerald-50 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  {STATION_LABELS[st][language]} ({tr(language, 'ສຳຜັດ', 'Touch')})
                </button>
              ))}
              <button
                type="button"
                onClick={() => void launchStationWindow(stationFilter, true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 font-bold text-sky-800 hover:bg-sky-100 cursor-pointer"
              >
                <Tv className="w-3 h-3" />
                {tr(language, 'ຈໍ TV ສະແດງຊື່ໆ (ບໍ່ສຳຜັດ)', 'TV Display-Only Window')}
              </button>
            </div>
          </div>
        )}

        {/* Compact Stage Summary Strip (always 4 boxes in 1 row) */}
        <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
          <div className="bg-white border border-[#E5DFD3] rounded-xl sm:rounded-2xl px-2 sm:px-3.5 py-2 sm:py-2.5 flex items-center justify-between gap-1 min-w-0">
            <span className="text-[10px] sm:text-xs font-semibold text-[#5C665E] truncate">
              {tr(language, 'ລໍຖ້າຮັບ', 'Pending')}
            </span>
            <span className="font-mono-num text-sm sm:text-lg font-bold text-[#B45309] shrink-0">
              {stageCounts.pending}
            </span>
          </div>
          <div className="bg-white border border-[#E5DFD3] rounded-xl sm:rounded-2xl px-2 sm:px-3.5 py-2 sm:py-2.5 flex items-center justify-between gap-1 min-w-0">
            <span className="text-[10px] sm:text-xs font-semibold text-[#5C665E] truncate">
              {tr(language, 'ກຳລັງດຳເນີນ', 'Preparing')}
            </span>
            <span className="font-mono-num text-sm sm:text-lg font-bold text-[#14532D] shrink-0">
              {stageCounts.preparing}
            </span>
          </div>
          <div className="bg-white border border-[#E5DFD3] rounded-xl sm:rounded-2xl px-2 sm:px-3.5 py-2 sm:py-2.5 flex items-center justify-between gap-1 min-w-0">
            <span className="text-[10px] sm:text-xs font-semibold text-[#5C665E] truncate">
              {tr(language, 'ແລ້ວພ້ອມເສີບ', 'Ready')}
            </span>
            <span className="font-mono-num text-sm sm:text-lg font-bold text-sky-700 shrink-0">
              {stageCounts.ready}
            </span>
          </div>
          <div className="bg-white border border-[#E5DFD3] rounded-xl sm:rounded-2xl px-2 sm:px-3.5 py-2 sm:py-2.5 flex items-center justify-between gap-1 min-w-0">
            <span className="text-[10px] sm:text-xs font-semibold text-[#5C665E] truncate">
              {tr(language, 'ເສີບແລ້ວ', 'Served')}
            </span>
            <span className="font-mono-num text-sm sm:text-lg font-bold text-[#5C665E] shrink-0">
              {stageCounts.served}
            </span>
          </div>
        </div>

        {/* Station Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <HorizontalScrollStrip className="flex items-center gap-2 max-w-full pb-0.5">
            {(['all', 'bar', 'kitchen', 'dessert'] as const).map((st) => {
              const count = stationCounts[st];
              const active = stationFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStationFilter(st)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition cursor-pointer ${
                    active
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-[#4B554E] border-[#E5DFD3] hover:bg-[#FAF7F2]'
                  }`}
                >
                  <span>
                    {st === 'all'
                      ? tr(language, 'ທຸກສະເຕຊັນ', 'All Stations')
                      : STATION_LABELS[st][language]}
                  </span>
                  <span
                    className={`font-mono-num text-[11px] px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/20 text-white' : 'bg-[#FAF7F2] text-[#1A241E]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </HorizontalScrollStrip>

          {kioskMode && (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C665E] cursor-pointer select-none pl-1">
              <input
                type="checkbox"
                checked={showServed}
                onChange={(e) => setShowServed(e.target.checked)}
                className="rounded border-[#E5DFD3] accent-[#14532D]"
              />
              {tr(language, 'ສະແດງອໍເດີ້ທີ່ເສີບແລ້ວ', 'Show Served Tickets')}
            </label>
          )}
        </div>

        {visibleTickets.length === 0 ? (
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-12 text-center text-sm text-[#6B756D]">
            <ChefHat className="w-10 h-10 mx-auto mb-2 text-[#B8AF9E]" />
            {tr(language, 'ບໍ່ມີອໍເດີ້ຄ້າງໃນຄົວ / ບາ ຕອນນີ້', 'All clear — no active kitchen or bar tickets')}
          </div>
        ) : (
          <div
            className={
              displayOnly
                ? 'kds-tickets-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4'
                : 'kds-tickets-grid grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5'
            }
          >
            {visibleTickets.map((ticket) => {
              const meta = STATUS_META[ticket.status] || STATUS_META.pending;
              const createdMs = timestampToMs(ticket.createdAt);
              const elapsedMins =
                createdMs > 0 ? Math.max(0, Math.floor((nowMs - createdMs) / 60000)) : 0;
              const isUrgent = ticket.status !== 'served' && elapsedMins >= 15;
              const isBusy = busyId === ticket.id;
              const queueRank = fifoRankById.get(ticket.id);

              const linkedOrder = orders.find((o) => o.id === ticket.orderId);
              const linkedOnline = onlineOrders.find(
                (o) => o.linkedOrderId === ticket.orderId || o.orderNumber === ticket.orderNumber
              );
              const linkedTable = linkedOrder?.tableId
                ? tables.find((t) => t.id === linkedOrder.tableId)
                : undefined;

              const customerName =
                ticket.customerName ||
                linkedOrder?.customerName ||
                linkedOrder?.memberName ||
                linkedOnline?.customerName ||
                '';
              const customerPhone =
                ticket.customerPhone ||
                linkedOrder?.customerPhone ||
                linkedOnline?.customerPhone ||
                '';

              const displayTableLabel = linkedTable
                ? `${linkedTable.code} · ${
                    language === 'lo' ? linkedTable.nameLo || linkedTable.name : linkedTable.name
                  }`
                : linkedOrder?.tableName || ticket.tableName;

              const guestCount = linkedOrder?.guestCount;

              const isHighlighted = highlightedId === ticket.id;
              return (
                <div
                  key={ticket.id}
                  data-kds-ticket-id={ticket.id}
                  className={`bg-white border-2 rounded-2xl overflow-hidden flex flex-col transition ${
                    isHighlighted
                      ? 'border-amber-500 ring-4 ring-amber-300 shadow-lg'
                      : isUrgent
                      ? 'border-rose-600 ring-2 ring-rose-200'
                      : meta.border
                  }`}
                >
                  <div className={`px-3.5 py-3 space-y-1.5 text-xs font-bold ${meta.header}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {queueRank && (
                            <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-lg bg-[#14532D] text-white font-mono-num text-xs font-extrabold shrink-0">
                              #{queueRank}
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 font-mono-num font-bold truncate ${
                              displayOnly ? 'text-base' : 'text-sm'
                            }`}
                          >
                            <UtensilsCrossed className="w-3.5 h-3.5 shrink-0" />
                            {displayTableLabel}
                          </span>
                          {ticket.source === 'online' && (
                            <span className="px-1.5 py-0.5 rounded bg-white/90 border border-current/20 text-[10px] font-bold">
                              {tr(language, 'ອອນລາຍ', 'Online')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-medium flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 opacity-90">
                          <span className="font-mono-num">{ticket.orderNumber}</span>
                          <span>·</span>
                          <span>{STATION_LABELS[ticket.station][language]}</span>
                          {guestCount && linkedOrder?.orderType === 'dine_in' ? (
                            <>
                              <span>·</span>
                              <span className="font-mono-num">
                                {guestCount} {tr(language, 'ຄົນ', 'g')}
                              </span>
                            </>
                          ) : null}
                          {createdMs > 0 && (
                            <>
                              <span>·</span>
                              <span
                                className={`inline-flex items-center gap-0.5 font-mono-num ${
                                  isUrgent ? 'text-rose-700 font-extrabold' : ''
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                {formatTimeHHMM(createdMs)}
                                {ticket.status !== 'served' && (
                                  <span>
                                    ({elapsedMins} {tr(language, 'ນ.', 'm')})
                                  </span>
                                )}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold whitespace-nowrap shrink-0 ${meta.badge}`}
                      >
                        {language === 'lo' ? meta.labelLo : meta.labelEn}
                      </span>
                    </div>

                    {/* Customer Name & Phone Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 border-t border-black/10 text-sm sm:text-[15px] font-bold text-[#1A241E]">
                      <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                        <User className="w-4 h-4 shrink-0 text-[#14532D]" />
                        <span className="truncate">
                          {customerName || tr(language, 'ລູກຄ້າທົ່ວໄປ', 'Walk-in Guest')}
                        </span>
                      </span>
                      {customerPhone ? (
                        <span className="inline-flex items-center gap-1.5 font-mono-num text-sm sm:text-[15px] font-bold text-[#14532D] bg-white/80 px-2 py-0.5 rounded-lg border border-black/10 shrink-0">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          {customerPhone}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono-num text-xs text-[#6B756D] font-medium shrink-0">
                          <Phone className="w-3.5 h-3.5 shrink-0 opacity-60" />
                          —
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    onClick={() => {
                      if (
                        canJumpToPos &&
                        (ticket.status === 'ready' || ticket.status === 'served')
                      ) {
                        void handleOpenTicketInPos(ticket);
                      }
                    }}
                    title={
                      canJumpToPos && (ticket.status === 'ready' || ticket.status === 'served')
                        ? tr(
                            language,
                            'ກົດເພື່ອໄປໜ້າຂາຍ / ຮັບເງິນ',
                            'Click to open this order in POS for payment'
                          )
                        : undefined
                    }
                    className={`p-3.5 flex-1 space-y-2.5 overflow-y-auto overscroll-contain ${
                      displayOnly ? 'max-h-96' : 'max-h-72'
                    } ${
                      canJumpToPos && (ticket.status === 'ready' || ticket.status === 'served')
                        ? 'cursor-pointer hover:bg-emerald-50/40 transition'
                        : ''
                    }`}
                  >
                    {ticket.items.map((item) => {
                      const hasRecipe = recipes.some((r) => r.productId === item.productId);
                      const modSummary =
                        item.modifiers && item.modifiers.length > 0
                          ? item.modifiers.map((m) => m.optionName).join(' · ')
                          : '';
                      const showSeparateMod = modSummary && !(item.note || '').includes(modSummary);
                      return (
                        <div
                          key={item.lineId}
                          className="flex items-start justify-between gap-2 pb-2 border-b last:border-b-0 border-[#F0EAE0]"
                        >
                          <div className="min-w-0">
                            <div
                              className={`font-bold text-[#1A241E] ${
                                displayOnly ? 'text-base sm:text-lg' : 'text-sm sm:text-[15px]'
                              }`}
                            >
                              <span className="font-mono-num text-[#B45309] mr-1.5">
                                {item.qty}×
                              </span>
                              {language === 'lo' ? item.nameLo : item.name}
                            </div>
                            {showSeparateMod && (
                              <div
                                className={`font-semibold text-[#14532D] mt-0.5 ${
                                  displayOnly ? 'text-sm' : 'text-xs'
                                }`}
                              >
                                {modSummary}
                              </div>
                            )}
                            {item.note && (
                              <div className="text-xs text-[#5C665E] bg-[#FAF7F2] px-2 py-0.5 rounded-md mt-1 border border-[#EFE9DD]">
                                {item.note}
                              </div>
                            )}
                          </div>
                          {hasRecipe && !displayOnly && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setGuideProductId(item.productId);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] text-[11px] font-bold text-[#14532D] hover:bg-[#EFE9DD] shrink-0 cursor-pointer"
                            >
                              <BookOpen className="w-3 h-3" />
                              {tr(language, 'ສູດ', 'Guide')}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {canJumpToPos && (ticket.status === 'ready' || ticket.status === 'served') && (
                      <div className="text-[11px] font-bold text-[#14532D] bg-emerald-50/80 border border-emerald-200 rounded-lg px-2.5 py-1 text-center">
                        {tr(
                          language,
                          'ແຕ່ງສຳເລັດແລ້ວ · ກົດລາຍການນີ້ເພື່ອໄປໜ້າຂາຍ / ຮັບເງິນ →',
                          'Completed · Tap to open in POS / Collect Payment →'
                        )}
                      </div>
                    )}
                  </div>

                  {/* Footer Action Bar: Touchscreen Big Buttons vs Display-Only Readout */}
                  {displayOnly ? (
                    <div className={`px-3.5 py-2.5 border-t border-[#E5DFD3] text-center text-xs font-extrabold ${meta.header}`}>
                      {queueRank ? `#${queueRank} · ` : ''}
                      {language === 'lo' ? meta.labelLo : meta.labelEn}
                    </div>
                  ) : (
                    <div className="p-3 bg-[#FAF7F2] border-t border-[#E5DFD3] flex gap-2">
                      {ticket.status === 'pending' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAdvanceStatus(ticket.id, 'preparing')}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#B45309] text-white font-bold hover:bg-[#92400E] disabled:opacity-50 cursor-pointer ${
                            kioskMode ? 'py-3.5 text-sm' : 'py-2.5 text-xs'
                          }`}
                        >
                          <Flame className="w-4 h-4" />
                          {tr(language, 'ເລີ່ມເຮັດ (ກຳລັງດຳເນີນ)', 'Start Prep')}
                        </button>
                      )}
                      {ticket.status === 'preparing' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAdvanceStatus(ticket.id, 'ready')}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#114224] disabled:opacity-50 cursor-pointer ${
                            kioskMode ? 'py-3.5 text-sm' : 'py-2.5 text-xs'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {tr(language, 'ແລ້ວພ້ອມເສີບ', 'Mark Ready')}
                        </button>
                      )}
                      {ticket.status === 'ready' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAdvanceStatus(ticket.id, 'served')}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-700 text-white font-bold hover:bg-sky-800 disabled:opacity-50 cursor-pointer ${
                              kioskMode ? 'py-3.5 text-sm' : 'py-2.5 text-xs'
                            }`}
                          >
                            <CheckCheck className="w-4 h-4" />
                            {tr(language, 'ເສີບແລ້ວ ✓', 'Mark Served ✓')}
                          </button>
                          {canJumpToPos && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleOpenTicketInPos(ticket)}
                              className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] disabled:opacity-50 cursor-pointer shrink-0"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              {tr(language, 'ຮັບເງິນ', 'POS')}
                            </button>
                          )}
                        </>
                      )}
                      {ticket.status === 'served' && (
                        canJumpToPos ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOpenTicketInPos(ticket)}
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] disabled:opacity-50 cursor-pointer"
                          >
                            <CreditCard className="w-4 h-4" />
                            {tr(language, 'ໄປໜ້າຂາຍ / ຮັບເງິນ', 'Open POS / Collect Payment')}
                          </button>
                        ) : (
                          <div className="w-full text-center text-xs font-bold text-[#14532D] py-1.5">
                            ✓ {tr(language, 'ເສີບແລ້ວ', 'Served')}
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Embedded Quick Visual Prep Guide Modal */}
      <DraggableModal
        open={Boolean(guideProductId)}
        onClose={() => setGuideProductId(null)}
        storageKey="kds_recipe_guide"
        title={
          activeGuideProduct
            ? language === 'lo'
              ? activeGuideProduct.nameLo
              : activeGuideProduct.name
            : tr(language, 'ຄູ່ມືວິທີເຮັດ', 'Prep Guide')
        }
        subtitle={
          activeGuide
            ? `${activeGuide.prepMinutes} ${tr(language, 'ນາທີ', 'min')} · ${
                language === 'lo' ? activeGuide.servingVesselLo : activeGuide.servingVessel
              }`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {activeGuide ? (
          <div className="space-y-4">
            <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5">
              <div className="text-xs font-bold uppercase text-[#5C665E] mb-2">
                {tr(language, 'ສ່ວນປະສົມ (1 ຊຸດ)', 'Ingredients (1 Portion)')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeGuide.ingredients.map((ing) => (
                  <div
                    key={ing.id}
                    className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-[#E5DFD3] text-xs"
                  >
                    <span className="font-medium text-[#1A241E]">
                      {language === 'lo' ? ing.nameLo : ing.name}
                    </span>
                    <span className="font-mono-num font-bold text-[#14532D]">
                      {ing.qty} {language === 'lo' ? ing.unitLabelLo : ing.unitLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase text-[#5C665E]">
                {tr(language, 'ຂັ້ນຕອນການເຮັດ', 'Step-by-Step')}
              </div>
              {activeGuide.steps.map((s) => (
                <div key={s.stepNo} className="flex gap-3 p-3 rounded-xl border border-[#E5DFD3] bg-white">
                  <div className="w-7 h-7 rounded-lg bg-[#14532D] text-white font-mono-num text-xs font-bold flex items-center justify-center shrink-0">
                    {s.stepNo}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-xs text-[#1A241E] flex items-center gap-2">
                      <span>{language === 'lo' ? s.titleLo : s.title}</span>
                      {s.durationSec && (
                        <span className="font-mono-num text-[11px] text-[#B45309] inline-flex items-center gap-0.5">
                          <Clock className="w-3 h-3" /> {s.durationSec}s
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#4B554E] mt-1 leading-relaxed">
                      {language === 'lo' ? s.instructionLo : s.instruction}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-[#6B756D]">
            {tr(language, 'ຍັງບໍ່ມີຄູ່ມືສູດສຳລັບເມນູນີ້', 'No recipe guide yet')}
          </p>
        )}
      </DraggableModal>

      <CustomerDisplayLauncherModal
        open={launcherOpen}
        onClose={() => setLauncherOpen(false)}
        initialPreset={
          (stationFilter === 'kitchen'
            ? 'kds_kitchen'
            : stationFilter === 'bar'
            ? 'kds_bar'
            : stationFilter === 'dessert'
            ? 'kds_dessert'
            : 'kds_all') as DisplayScreenPreset
        }
        initialDisplayOnly={displayOnly}
      />
    </div>
  );
};
