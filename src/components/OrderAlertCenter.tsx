import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Calendar,
  ChefHat,
  ChevronRight,
  Package,
  Play,
  ShoppingBag,
  Trash2,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import {
  AlertJumpTarget,
  AppView,
  KitchenTicket,
  OnlineOrder,
  TableReservation,
} from '../types/cafe';
import { STATION_LABELS, tr } from '../constants/i18n';
import {
  formatDateTimeShort,
  formatIsoToDDMMYY,
  formatTimeHHMM,
  timestampToMs,
} from '../utils/csvHelper';
import {
  attachAutoAudioUnlock,
  isAudioReady,
  loadSoundPrefs,
  playNewOrderChime,
  playOnlineOrderChime,
  playReadyToServeChime,
  playReservationChime,
  saveSoundPrefs,
  SoundAlertPrefs,
  subscribeAudioReady,
  subscribeSoundPrefs,
  unlockAudioContext,
} from '../utils/soundAlerts';

export type AlertKind = 'new_kds' | 'new_online' | 'new_reservation' | 'ready' | 'low_stock';

interface AlertItem {
  id: string;
  dedupeKey?: string;
  kind: AlertKind;
  title: string;
  subtitle: string;
  itemsLine?: string;
  jump: AlertJumpTarget;
  createdAtMs: number;
  muted: boolean;
}

interface Props {
  onSelectView: (view: AppView) => void;
  onNavigateAlert?: (target: AlertJumpTarget) => void;
  mutedWhenHidden?: boolean;
}

const TOAST_TTL_MS = 10000;
const MAX_HISTORY = 15;

export const OrderAlertCenter: React.FC<Props> = ({
  onSelectView,
  onNavigateAlert,
  mutedWhenHidden = false,
}) => {
  const {
    language,
    activeBranchId,
    kitchenTickets,
    onlineOrders,
    reservations,
    ingredients,
    hasPermission,
  } = useCafe();

  const [prefs, setPrefs] = useState<SoundAlertPrefs>(() => loadSoundPrefs());
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverTab, setPopoverTab] = useState<'alerts' | 'sound'>('alerts');
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isAudioReady());
  const [toasts, setToasts] = useState<AlertItem[]>([]);
  const [history, setHistory] = useState<AlertItem[]>([]);
  const [dismissedLiveKeys, setDismissedLiveKeys] = useState<Set<string>>(() => new Set());

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const languageRef = useRef(language);
  languageRef.current = language;
  const mutedWhenHiddenRef = useRef(mutedWhenHidden);
  mutedWhenHiddenRef.current = mutedWhenHidden;

  // Baseline tracking per branch so initial snapshot / branch switches never spam sounds
  const trackedBranchRef = useRef<string>('');
  const armedRef = useRef<boolean>(false);
  const armTimerRef = useRef<number | null>(null);
  const seenTicketStatusRef = useRef<Map<string, KitchenTicket['status']>>(new Map());
  const seenOnlineStatusRef = useRef<Map<string, OnlineOrder['status']>>(new Map());
  const seenResIdsRef = useRef<Set<string>>(new Set());
  const seenLowStockIdsRef = useRef<Set<string>>(new Set());

  // Sound cooldown guards to prevent overlapping chimes on batch updates
  const lastSoundAtRef = useRef<{ newOrder: number; reservation: number; ready: number }>({
    newOrder: 0,
    reservation: 0,
    ready: 0,
  });
  const recentReadyOrdersRef = useRef<Map<string, number>>(new Map());
  const pendingSoundRef = useRef<{ kind: 'kds' | 'online' | 'reservation' | 'ready'; ts: number } | null>(null);

  const canViewPos = hasPermission('pos', 'view');
  const canViewKds = hasPermission('kds', 'view');
  const canViewOnline = hasPermission('online_orders', 'view');
  const canViewInventory = hasPermission('inventory', 'view');

  const triggerJump = (target: AlertJumpTarget) => {
    if (onNavigateAlert) {
      onNavigateAlert(target);
    } else {
      onSelectView(target.view);
    }
  };

  useEffect(() => {
    return subscribeSoundPrefs((next) => setPrefs(next));
  }, []);

  useEffect(() => {
    const replayPending = () => {
      const pending = pendingSoundRef.current;
      if (pending && Date.now() - pending.ts < 300000) {
        pendingSoundRef.current = null;
        const p = prefsRef.current;
        if (!p.masterEnabled) return;
        if (pending.kind === 'reservation' && p.reservationEnabled) {
          void playReservationChime(p.volume);
        } else if (pending.kind === 'ready' && p.readyToServeEnabled) {
          void playReadyToServeChime(p.volume);
        } else if (pending.kind === 'online' && p.newOrderEnabled) {
          void playOnlineOrderChime(p.volume);
        } else if (pending.kind === 'kds' && p.newOrderEnabled) {
          void playNewOrderChime(p.volume);
        }
      }
    };

    const unsubUnlock = attachAutoAudioUnlock(() => {
      setAudioUnlocked(true);
      replayPending();
    });
    const unsubReady = subscribeAudioReady((ready) => {
      setAudioUnlocked(ready);
      if (ready) replayPending();
    });
    return () => {
      unsubUnlock();
      unsubReady();
    };
  }, []);

  // Close popover on Escape
  useEffect(() => {
    if (!popoverOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [popoverOpen]);

  const updatePrefs = (patch: Partial<SoundAlertPrefs>) => {
    const next: SoundAlertPrefs = { ...prefsRef.current, ...patch };
    setPrefs(next);
    saveSoundPrefs(next);
  };

  const pushAlert = (
    alert: AlertItem,
    playKind: 'kds' | 'online' | 'reservation' | 'ready' | 'silent',
    skipSound = false
  ) => {
    setHistory((prev) => [alert, ...prev].slice(0, MAX_HISTORY));
    if (mutedWhenHiddenRef.current) return;

    setToasts((prev) => [alert, ...prev].slice(0, 4));

    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== alert.id));
    }, TOAST_TTL_MS);

    if (skipSound || playKind === 'silent') return;
    const p = prefsRef.current;
    if (!p.masterEnabled) return;
    const now = Date.now();

    if (playKind === 'ready') {
      if (!p.readyToServeEnabled) return;
      if (now - lastSoundAtRef.current.ready < 700) return;
      lastSoundAtRef.current.ready = now;
      void playReadyToServeChime(p.volume).then((ok) => {
        if (ok) setAudioUnlocked(true);
        else pendingSoundRef.current = { kind: 'ready', ts: Date.now() };
      });
    } else if (playKind === 'reservation') {
      if (!p.reservationEnabled) return;
      if (now - lastSoundAtRef.current.reservation < 700) return;
      lastSoundAtRef.current.reservation = now;
      void playReservationChime(p.volume).then((ok) => {
        if (ok) setAudioUnlocked(true);
        else pendingSoundRef.current = { kind: 'reservation', ts: Date.now() };
      });
    } else {
      if (!p.newOrderEnabled) return;
      if (now - lastSoundAtRef.current.newOrder < 700) return;
      lastSoundAtRef.current.newOrder = now;
      const fn = playKind === 'online' ? playOnlineOrderChime : playNewOrderChime;
      void fn(p.volume).then((ok) => {
        if (ok) setAudioUnlocked(true);
        else pendingSoundRef.current = { kind: playKind, ts: Date.now() };
      });
    }
  };

  // Reset tracking when activeBranchId changes
  useEffect(() => {
    if (!activeBranchId) return;
    if (trackedBranchRef.current !== activeBranchId) {
      trackedBranchRef.current = activeBranchId;
      armedRef.current = false;
      seenTicketStatusRef.current = new Map();
      seenOnlineStatusRef.current = new Map();
      seenResIdsRef.current = new Set();
      seenLowStockIdsRef.current = new Set();
      setDismissedLiveKeys(new Set());
      if (armTimerRef.current) window.clearTimeout(armTimerRef.current);

      for (const t of kitchenTickets) {
        if (t.branchId === activeBranchId) {
          seenTicketStatusRef.current.set(t.id, t.status);
        }
      }
      for (const o of onlineOrders) {
        if (o.branchId === activeBranchId) {
          seenOnlineStatusRef.current.set(o.id, o.status);
        }
      }
      for (const r of reservations) {
        if (r.branchId === activeBranchId) {
          seenResIdsRef.current.add(r.id);
        }
      }
      for (const ing of ingredients) {
        if ((ing.branchStocks?.[activeBranchId] ?? 0) <= ing.minStock) {
          seenLowStockIdsRef.current.add(ing.id);
        }
      }

      armTimerRef.current = window.setTimeout(() => {
        armedRef.current = true;
      }, 800);
    }
  }, [activeBranchId, kitchenTickets, onlineOrders, reservations, ingredients]);

  useEffect(() => {
    return () => {
      if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    };
  }, []);

  // Watch kitchenTickets for NEW pending orders & READY-to-serve transitions
  useEffect(() => {
    if (!activeBranchId || trackedBranchRef.current !== activeBranchId) return;
    const branchList = kitchenTickets.filter((t) => t.branchId === activeBranchId);

    if (!armedRef.current) {
      for (const t of branchList) {
        seenTicketStatusRef.current.set(t.id, t.status);
      }
      return;
    }

    const lang = languageRef.current;
    const map = seenTicketStatusRef.current;

    for (const t of branchList) {
      const prev = map.get(t.id);
      map.set(t.id, t.status);

      const stationTxt = STATION_LABELS[t.station]?.[lang] || t.station;
      const itemsSummary = t.items
        .slice(0, 3)
        .map((it) => `${lang === 'lo' ? it.nameLo : it.name} ×${it.qty}`)
        .join(', ');
      const extraCount = t.items.length > 3 ? ` +${t.items.length - 3}` : '';
      const itemsLine = itemsSummary ? `${itemsSummary}${extraCount}` : undefined;
      const whereTxt = t.tableName || t.orderNumber;

      if (prev === undefined) {
        if (t.status === 'pending') {
          const p = prefsRef.current;
          const willRing = p.masterEnabled && p.newOrderEnabled;
          pushAlert(
            {
              id: `kds_new_${t.id}_${Date.now()}`,
              dedupeKey: `kds_pending_${t.id}`,
              kind: 'new_kds',
              title: tr(lang, 'ມີອໍເດີ້ໃໝ່ເຂົ້າ!', 'New Order Incoming!'),
              subtitle: `${whereTxt} · ${t.orderNumber} (${stationTxt})`,
              itemsLine,
              jump: { view: 'kds', kdsTicketId: t.id, kdsStation: 'all' },
              createdAtMs: Date.now(),
              muted: !willRing,
            },
            'kds'
          );
        } else if (t.status === 'ready') {
          const p = prefsRef.current;
          const willRing = p.masterEnabled && p.readyToServeEnabled;
          recentReadyOrdersRef.current.set(t.orderNumber, Date.now());
          pushAlert(
            {
              id: `kds_ready_${t.id}_${Date.now()}`,
              dedupeKey: `kds_ready_${t.id}`,
              kind: 'ready',
              title: tr(lang, 'ເມນູແລ້ວ ພ້ອມເສີບ!', 'Menu Ready to Serve!'),
              subtitle: `${whereTxt} · ${t.orderNumber} (${stationTxt})`,
              itemsLine,
              jump: canViewPos
                ? { view: 'pos', posOrderId: t.orderId }
                : { view: 'kds', kdsTicketId: t.id, kdsStation: 'all' },
              createdAtMs: Date.now(),
              muted: !willRing,
            },
            'ready'
          );
        }
      } else if (prev !== 'ready' && prev !== 'served' && t.status === 'ready') {
        const p = prefsRef.current;
        const willRing = p.masterEnabled && p.readyToServeEnabled;
        recentReadyOrdersRef.current.set(t.orderNumber, Date.now());
        pushAlert(
          {
            id: `kds_ready_${t.id}_${Date.now()}`,
            dedupeKey: `kds_ready_${t.id}`,
            kind: 'ready',
            title: tr(lang, 'ເມນູແລ້ວ ພ້ອມເສີບ!', 'Menu Ready to Serve!'),
            subtitle: `${whereTxt} · ${t.orderNumber} (${stationTxt})`,
            itemsLine,
            jump: canViewPos
              ? { view: 'pos', posOrderId: t.orderId }
              : { view: 'kds', kdsTicketId: t.id, kdsStation: 'all' },
            createdAtMs: Date.now(),
            muted: !willRing,
          },
          'ready'
        );
      }
    }
  }, [kitchenTickets, activeBranchId, canViewPos]);

  // Watch onlineOrders for NEW online orders & READY transitions
  useEffect(() => {
    if (!activeBranchId || trackedBranchRef.current !== activeBranchId) return;
    const branchList = onlineOrders.filter((o) => o.branchId === activeBranchId);

    if (!armedRef.current) {
      for (const o of branchList) {
        seenOnlineStatusRef.current.set(o.id, o.status);
      }
      return;
    }

    const lang = languageRef.current;
    const map = seenOnlineStatusRef.current;

    for (const o of branchList) {
      const prev = map.get(o.id);
      map.set(o.id, o.status);

      const itemsSummary = o.items
        .slice(0, 3)
        .map((it) => `${lang === 'lo' ? it.nameLo : it.name} ×${it.qty}`)
        .join(', ');
      const extraCount = o.items.length > 3 ? ` +${o.items.length - 3}` : '';
      const itemsLine = itemsSummary ? `${itemsSummary}${extraCount}` : undefined;

      if (prev === undefined && o.status === 'received') {
        const p = prefsRef.current;
        const willRing = p.masterEnabled && p.newOrderEnabled;
        pushAlert(
          {
            id: `onl_new_${o.id}_${Date.now()}`,
            dedupeKey: `onl_received_${o.id}`,
            kind: 'new_online',
            title: tr(lang, 'ມີອໍເດີ້ອອນລາຍໃໝ່!', 'New Online Order!'),
            subtitle: `${o.orderNumber} · ${o.customerName}${o.customerPhone ? ` (${o.customerPhone})` : ''}`,
            itemsLine,
            jump: canViewPos
              ? { view: 'pos', onlineOrderId: o.id, posOrderId: o.linkedOrderId }
              : { view: 'online_orders', onlineOrderId: o.id },
            createdAtMs: Date.now(),
            muted: !willRing,
          },
          'online'
        );
      } else if (prev !== undefined && prev !== 'ready' && prev !== 'completed' && o.status === 'ready') {
        const lastKdsReady = recentReadyOrdersRef.current.get(o.orderNumber) || 0;
        if (Date.now() - lastKdsReady < 3000) continue;
        const p = prefsRef.current;
        const willRing = p.masterEnabled && p.readyToServeEnabled;
        pushAlert(
          {
            id: `onl_ready_${o.id}_${Date.now()}`,
            dedupeKey: `onl_ready_${o.id}`,
            kind: 'ready',
            title: tr(lang, 'ອໍເດີ້ອອນລາຍ ພ້ອມເສີບ/ສົ່ງ!', 'Online Order Ready!'),
            subtitle: `${o.orderNumber} · ${o.customerName}`,
            itemsLine,
            jump: canViewPos
              ? { view: 'pos', onlineOrderId: o.id, posOrderId: o.linkedOrderId }
              : { view: 'online_orders', onlineOrderId: o.id },
            createdAtMs: Date.now(),
            muted: !willRing,
          },
          'ready'
        );
      }
    }
  }, [onlineOrders, activeBranchId, canViewPos]);

  // Watch reservations for NEW table bookings
  useEffect(() => {
    if (!activeBranchId || trackedBranchRef.current !== activeBranchId) return;
    const branchList = reservations.filter((r) => r.branchId === activeBranchId);

    if (!armedRef.current) {
      for (const r of branchList) {
        seenResIdsRef.current.add(r.id);
      }
      return;
    }

    const lang = languageRef.current;
    const set = seenResIdsRef.current;

    for (const r of branchList as TableReservation[]) {
      if (set.has(r.id)) continue;
      set.add(r.id);
      if (r.status !== 'pending') continue;
      const p = prefsRef.current;
      const willRing = p.masterEnabled && p.reservationEnabled;
      const bookedMs = timestampToMs(r.createdAt) || Date.now();
      const bookedStr = formatDateTimeShort(bookedMs);
      const visitStr = `${formatIsoToDDMMYY(r.date)} - ${r.time}`;
      pushAlert(
        {
          id: `res_new_${r.id}_${Date.now()}`,
          dedupeKey: `res_pending_${r.id}`,
          kind: 'new_reservation',
          title: tr(lang, 'ມີການຈອງໂຕະໃໝ່!', 'New Table Booking!'),
          subtitle: `${r.tableCode || r.reservationNumber} · ${r.guestName} (${r.guests} ${tr(lang, 'ຄົນ', 'ppl')})`,
          itemsLine: `${tr(lang, 'ຈອງ', 'Booked')} ${bookedStr} · ${tr(lang, 'ເຂົ້າ', 'Visit')} ${visitStr}`,
          jump: canViewPos
            ? { view: 'pos', reservationId: r.id, posOrderId: r.linkedOrderId }
            : { view: 'online_orders', reservationId: r.id },
          createdAtMs: Date.now(),
          muted: !willRing,
        },
        'reservation'
      );
    }
  }, [reservations, activeBranchId, canViewPos]);

  // Watch ingredients dropping low or out of stock live
  useEffect(() => {
    if (!activeBranchId || trackedBranchRef.current !== activeBranchId || !canViewInventory) return;
    if (!armedRef.current) return;
    const lang = languageRef.current;
    const set = seenLowStockIdsRef.current;

    for (const ing of ingredients) {
      const qty = ing.branchStocks?.[activeBranchId] ?? 0;
      if (qty <= ing.minStock) {
        if (!set.has(ing.id)) {
          set.add(ing.id);
          pushAlert(
            {
              id: `stk_low_${ing.id}_${Date.now()}`,
              dedupeKey: `stk_low_${ing.id}`,
              kind: 'low_stock',
              title:
                qty <= 0
                  ? tr(lang, 'ວັດຖຸດິບໝົດສະຕັອກ!', 'Ingredient Out of Stock!')
                  : tr(lang, 'ວັດຖຸດິບໃກ້ໝົດ!', 'Low Stock Warning!'),
              subtitle: `${lang === 'lo' ? ing.nameLo : ing.name}`,
              itemsLine: `${tr(lang, 'ຄົງເຫຼືອ', 'On hand')}: ${qty.toLocaleString()} ${ing.baseUnit} (${tr(lang, 'ຂັ້ນຕ່ຳ', 'Min')} ${ing.minStock})`,
              jump: { view: 'inventory', ingredientId: ing.id },
              createdAtMs: Date.now(),
              muted: true,
            },
            'silent',
            true
          );
        }
      } else {
        set.delete(ing.id);
      }
    }
  }, [ingredients, activeBranchId, canViewInventory]);

  // Live active notifications derived from current Firestore state (always visible even after refresh!)
  const liveNotifications = useMemo<AlertItem[]>(() => {
    const list: AlertItem[] = [];

    // 1. Waiting / Ready Online Orders
    if (canViewPos || canViewOnline) {
      for (const o of onlineOrders) {
        if (o.branchId !== activeBranchId) continue;
        if (o.status !== 'received' && o.status !== 'ready' && o.status !== 'delivering') continue;
        const dedupeKey =
          o.status === 'received' ? `onl_received_${o.id}` : `onl_ready_${o.id}`;
        if (dismissedLiveKeys.has(dedupeKey)) continue;
        const itemsSummary = o.items
          .slice(0, 3)
          .map((it) => `${language === 'lo' ? it.nameLo : it.name} ×${it.qty}`)
          .join(', ');
        const extraCount = o.items.length > 3 ? ` +${o.items.length - 3}` : '';
        list.push({
          id: `live_${dedupeKey}`,
          dedupeKey,
          kind: o.status === 'received' ? 'new_online' : 'ready',
          title:
            o.status === 'received'
              ? tr(language, 'ອໍເດີ້ອອນລາຍໃໝ່ (ລໍຖ້າຮັບ)', 'New Online Order (Pending)')
              : o.status === 'delivering'
              ? tr(language, 'ກຳລັງຈັດສົ່ງອໍເດີ້ອອນລາຍ', 'Online Delivery Out')
              : tr(language, 'ອໍເດີ້ອອນລາຍ ພ້ອມຮັບ/ສົ່ງ', 'Online Order Ready'),
          subtitle: `${o.orderNumber} · ${o.customerName}${o.customerPhone ? ` (${o.customerPhone})` : ''}`,
          itemsLine: itemsSummary ? `${itemsSummary}${extraCount}` : undefined,
          jump: canViewPos
            ? { view: 'pos', onlineOrderId: o.id, posOrderId: o.linkedOrderId }
            : { view: 'online_orders', onlineOrderId: o.id },
          createdAtMs: timestampToMs(o.updatedAt) || timestampToMs(o.createdAt) || Date.now(),
          muted: false,
        });
      }
    }

    // 2. Pending Table Reservations
    if (canViewPos || canViewOnline) {
      for (const r of reservations) {
        if (r.branchId !== activeBranchId || r.status !== 'pending') continue;
        const dedupeKey = `res_pending_${r.id}`;
        if (dismissedLiveKeys.has(dedupeKey)) continue;
        const visitStr = `${formatIsoToDDMMYY(r.date)} · ${r.time}`;
        list.push({
          id: `live_${dedupeKey}`,
          dedupeKey,
          kind: 'new_reservation',
          title: tr(language, 'ຈອງໂຕະໃໝ່ (ລໍຖ້າຢືນຢັນ)', 'Table Booking (Pending)'),
          subtitle: `${r.tableCode || r.reservationNumber} · ${r.guestName} (${r.guests} ${tr(language, 'ຄົນ', 'ppl')})`,
          itemsLine: `${tr(language, 'ເຂົ້າຮ້ານ', 'Visit')}: ${visitStr}`,
          jump: canViewPos
            ? { view: 'pos', reservationId: r.id, posOrderId: r.linkedOrderId }
            : { view: 'online_orders', reservationId: r.id },
          createdAtMs: timestampToMs(r.createdAt) || Date.now(),
          muted: false,
        });
      }
    }

    // 3. Ready / Pending KDS Tickets
    if (canViewKds || canViewPos) {
      for (const t of kitchenTickets) {
        if (t.branchId !== activeBranchId) continue;
        if (t.status !== 'pending' && t.status !== 'ready') continue;
        const dedupeKey = t.status === 'ready' ? `kds_ready_${t.id}` : `kds_pending_${t.id}`;
        if (dismissedLiveKeys.has(dedupeKey)) continue;
        const stationTxt = STATION_LABELS[t.station]?.[language] || t.station;
        const itemsSummary = t.items
          .slice(0, 3)
          .map((it) => `${language === 'lo' ? it.nameLo : it.name} ×${it.qty}`)
          .join(', ');
        const extraCount = t.items.length > 3 ? ` +${t.items.length - 3}` : '';
        const whereTxt = t.tableName || t.orderNumber;
        list.push({
          id: `live_${dedupeKey}`,
          dedupeKey,
          kind: t.status === 'ready' ? 'ready' : 'new_kds',
          title:
            t.status === 'ready'
              ? tr(language, 'ເມນູແລ້ວ ພ້ອມເສີບ!', 'Ready to Serve!')
              : tr(language, 'ອໍເດີ້ລໍຖ້າເຮັດໃນຄົວ/ບາ', 'Pending in Kitchen/Bar'),
          subtitle: `${whereTxt} · ${t.orderNumber} (${stationTxt})`,
          itemsLine: itemsSummary ? `${itemsSummary}${extraCount}` : undefined,
          jump:
            t.status === 'ready' && canViewPos
              ? { view: 'pos', posOrderId: t.orderId }
              : { view: 'kds', kdsTicketId: t.id, kdsStation: 'all' },
          createdAtMs: timestampToMs(t.updatedAt) || timestampToMs(t.createdAt) || Date.now(),
          muted: false,
        });
      }
    }

    // 4. Low / Out-of-Stock Ingredients
    if (canViewInventory) {
      for (const ing of ingredients) {
        const qty = ing.branchStocks?.[activeBranchId] ?? 0;
        const isManualLow = ing.kitchenStatus === 'low' || ing.kitchenStatus === 'out';
        if (qty > ing.minStock && !isManualLow) continue;
        const dedupeKey = `stk_low_${ing.id}`;
        if (dismissedLiveKeys.has(dedupeKey)) continue;
        list.push({
          id: `live_${dedupeKey}`,
          dedupeKey,
          kind: 'low_stock',
          title:
            qty <= 0
              ? tr(language, 'ໝົດສະຕັອກ:', 'Out of Stock:') +
                ` ${language === 'lo' ? ing.nameLo : ing.name}`
              : tr(language, 'ສາງໃກ້ໝົດ:', 'Low Stock:') +
                ` ${language === 'lo' ? ing.nameLo : ing.name}`,
          subtitle: `${tr(language, 'ຄົງເຫຼືອ', 'On hand')}: ${qty.toLocaleString()} ${ing.baseUnit} · ${tr(language, 'ຂັ້ນຕ່ຳ', 'Min')} ${ing.minStock} ${ing.baseUnit}`,
          itemsLine: ing.category,
          jump: { view: 'inventory', ingredientId: ing.id },
          createdAtMs: timestampToMs(ing.updatedAt) || 0,
          muted: true,
        });
      }
    }

    return list.sort((a, b) => {
      const rank = (k: AlertKind) =>
        k === 'new_online'
          ? 0
          : k === 'new_reservation'
          ? 1
          : k === 'ready'
          ? 2
          : k === 'new_kds'
          ? 3
          : 4;
      const rDiff = rank(a.kind) - rank(b.kind);
      if (rDiff !== 0) return rDiff;
      return b.createdAtMs - a.createdAtMs;
    });
  }, [
    onlineOrders,
    reservations,
    kitchenTickets,
    ingredients,
    activeBranchId,
    language,
    canViewPos,
    canViewOnline,
    canViewKds,
    canViewInventory,
    dismissedLiveKeys,
  ]);

  // Merge live notifications + recent event history without duplicates
  const allNotifications = useMemo<AlertItem[]>(() => {
    const seenKeys = new Set<string>();
    const combined: AlertItem[] = [];
    for (const item of liveNotifications) {
      if (item.dedupeKey) seenKeys.add(item.dedupeKey);
      combined.push(item);
    }
    for (const h of history) {
      if (h.dedupeKey && seenKeys.has(h.dedupeKey)) continue;
      combined.push(h);
    }
    return combined;
  }, [liveNotifications, history]);

  const badgeCount = allNotifications.length;

  const anySoundActive =
    prefs.masterEnabled &&
    (prefs.newOrderEnabled || prefs.reservationEnabled || prefs.readyToServeEnabled);

  const handleTestNewOrder = async () => {
    await unlockAudioContext(true);
    const ok = await playNewOrderChime(prefs.volume);
    if (ok) setAudioUnlocked(true);
  };

  const handleTestReservation = async () => {
    await unlockAudioContext(true);
    const ok = await playReservationChime(prefs.volume);
    if (ok) setAudioUnlocked(true);
  };

  const handleTestReady = async () => {
    await unlockAudioContext(true);
    const ok = await playReadyToServeChime(prefs.volume);
    if (ok) setAudioUnlocked(true);
  };

  const handleToggleMaster = () => {
    const nextVal = !prefs.masterEnabled;
    updatePrefs({ masterEnabled: nextVal });
    if (nextVal) {
      void unlockAudioContext(true).then((ok) => {
        if (ok) {
          setAudioUnlocked(true);
          void playNewOrderChime(prefs.volume * 0.75);
        }
      });
    }
  };

  const getKindVisuals = (kind: AlertKind) => {
    if (kind === 'ready') {
      return {
        card: 'bg-sky-50/80 border-sky-200 hover:bg-sky-100/70',
        iconBg: 'bg-sky-100 text-sky-700',
        border: 'border-sky-500 bg-white',
        btn: 'bg-sky-600 hover:bg-sky-700',
        Icon: UtensilsCrossed,
      };
    }
    if (kind === 'new_online') {
      return {
        card: 'bg-teal-50/80 border-teal-200 hover:bg-teal-100/70',
        iconBg: 'bg-teal-100 text-teal-800',
        border: 'border-teal-600 bg-white',
        btn: 'bg-teal-700 hover:bg-teal-800',
        Icon: ShoppingBag,
      };
    }
    if (kind === 'new_reservation') {
      return {
        card: 'bg-violet-50/80 border-violet-200 hover:bg-violet-100/70',
        iconBg: 'bg-violet-100 text-violet-800',
        border: 'border-violet-600 bg-white',
        btn: 'bg-violet-700 hover:bg-violet-800',
        Icon: Calendar,
      };
    }
    if (kind === 'low_stock') {
      return {
        card: 'bg-rose-50/80 border-rose-200 hover:bg-rose-100/70',
        iconBg: 'bg-rose-100 text-rose-700',
        border: 'border-rose-500 bg-white',
        btn: 'bg-rose-600 hover:bg-rose-700',
        Icon: Package,
      };
    }
    return {
      card: 'bg-amber-50/80 border-amber-200 hover:bg-amber-100/70',
      iconBg: 'bg-amber-100 text-[#B45309]',
      border: 'border-[#B45309] bg-white',
      btn: 'bg-[#B45309] hover:bg-[#964407]',
      Icon: ChefHat,
    };
  };

  return (
    <>
      {/* Header Bell Notification & Sound Button (placed immediately before header selectors) */}
      <button
        type="button"
        onClick={() => {
          setPopoverOpen((v) => !v);
          void unlockAudioContext(true).then((ok) => {
            if (ok) setAudioUnlocked(true);
          });
        }}
        className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
          !anySoundActive
            ? 'border-stone-300 bg-stone-100 text-stone-600 hover:bg-stone-200'
            : badgeCount > 0
              ? 'border-amber-300 bg-amber-50 text-[#92400E] hover:bg-amber-100'
              : 'border-emerald-300 bg-emerald-50 text-[#14532D] hover:bg-emerald-100'
        }`}
        title={tr(
          language,
          'ແຈ້ງເຕືອນຂໍ້ຄວາມ & ສຽງເຕືອນລະບົບ',
          'Notifications & Sound Alerts'
        )}
        aria-label={tr(language, 'ແຈ້ງເຕືອນ', 'Notifications')}
      >
        {!anySoundActive ? (
          <BellOff className="w-4 h-4 shrink-0" />
        ) : badgeCount > 0 ? (
          <BellRing className="w-4 h-4 shrink-0 text-[#B45309] animate-pulse" />
        ) : (
          <Bell className="w-4 h-4 shrink-0" />
        )}
        <span className="hidden sm:inline">
          {tr(language, 'ແຈ້ງເຕືອນ', 'Alerts')}
        </span>
        {badgeCount > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-extrabold flex items-center justify-center shadow-sm">
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        )}
        {anySoundActive && !audioUnlocked && (
          <span
            className="w-2 h-2 rounded-full bg-[#B45309] animate-ping shrink-0"
            title={tr(language, 'ແຕະເພື່ອເປີດສຽງ', 'Tap to enable audio')}
          />
        )}
      </button>

      {/* Fixed Popover Panel rendered via portal */}
      {popoverOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[70]" onClick={() => setPopoverOpen(false)} />
            <div className="fixed top-14 right-2 sm:right-6 z-[75] w-[355px] max-w-[calc(100vw-1rem)] bg-white border border-[#D8D0C0] rounded-2xl shadow-2xl overflow-hidden text-xs">
              {/* Popover Header */}
              <div className="px-4 py-3 bg-[#14532D] text-white flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {anySoundActive ? (
                    <BellRing className="w-4 h-4 shrink-0" />
                  ) : (
                    <BellOff className="w-4 h-4 shrink-0 text-white/75" />
                  )}
                  <span className="font-bold text-sm truncate">
                    {tr(language, 'ສູນແຈ້ງເຕືອນ & ສຽງ', 'Alerts & Sound')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMaster}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold cursor-pointer ${
                      prefs.masterEnabled
                        ? 'bg-white/20 text-white hover:bg-white/30'
                        : 'bg-red-500/80 text-white hover:bg-red-500'
                    }`}
                  >
                    {prefs.masterEnabled ? (
                      <Volume2 className="w-3 h-3" />
                    ) : (
                      <VolumeX className="w-3 h-3" />
                    )}
                    {prefs.masterEnabled ? tr(language, 'ເປີດສຽງ', 'On') : tr(language, 'ປິດສຽງ', 'Muted')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPopoverOpen(false)}
                    className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Sub-tabs inside Bell popover: Text Notifications vs Sound Settings */}
              <div className="grid grid-cols-2 gap-1 p-1.5 bg-[#FAF7F2] border-b border-[#E5DFD3]">
                <button
                  type="button"
                  onClick={() => setPopoverTab('alerts')}
                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                    popoverTab === 'alerts'
                      ? 'bg-[#14532D] text-white shadow-sm'
                      : 'text-[#4B554E] hover:bg-[#EFE9DD]'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{tr(language, 'ຂໍ້ຄວາມແຈ້ງເຕືອນ', 'Messages')}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full font-mono-num text-[10px] ${
                        popoverTab === 'alerts' ? 'bg-white/25 text-white' : 'bg-red-600 text-white'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPopoverTab('sound')}
                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                    popoverTab === 'sound'
                      ? 'bg-[#14532D] text-white shadow-sm'
                      : 'text-[#4B554E] hover:bg-[#EFE9DD]'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{tr(language, 'ຕັ້ງຄ່າ & ທົດສອບສຽງ', 'Sound Setup')}</span>
                </button>
              </div>

              <div className="p-3 space-y-2.5 max-h-[72vh] overflow-y-auto overscroll-contain">
                {/* Audio Unlock Banner whenever browser hasn't unlocked WebAudio yet */}
                {anySoundActive && !audioUnlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      void unlockAudioContext(true).then((ok) => {
                        if (ok) {
                          setAudioUnlocked(true);
                          void playNewOrderChime(prefs.volume);
                        }
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 font-bold text-[11px] flex items-center justify-between gap-2 hover:bg-amber-100 cursor-pointer"
                  >
                    <span className="text-left flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-[#B45309]" />
                      {tr(
                        language,
                        'ແຕະປຸ່ມນີ້ 1 ຄັ້ງ ເພື່ອເປີດສຽງເຕືອນໃນເຄື່ອງນີ້',
                        'Tap once to enable browser alert sounds'
                      )}
                    </span>
                    <Volume2 className="w-4 h-4 shrink-0 text-[#B45309]" />
                  </button>
                )}

                {popoverTab === 'alerts' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#5C665E]">
                      <span className="font-bold">
                        {tr(
                          language,
                          'ກົດໃສ່ລາຍການດ້ານລຸ່ມເພື່ອເດັ້ງໄປໜ້ານັ້ນທັນທີ',
                          'Click any item below to jump straight to it'
                        )}
                      </span>
                      {allNotifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setHistory([]);
                            setDismissedLiveKeys(
                              new Set(
                                liveNotifications
                                  .map((n) => n.dedupeKey)
                                  .filter((k): k is string => Boolean(k))
                              )
                            );
                          }}
                          className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#6B756D] hover:text-red-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                          {tr(language, 'ລ້າງ', 'Clear')}
                        </button>
                      )}
                    </div>

                    {allNotifications.length === 0 ? (
                      <div className="py-8 text-center space-y-1.5 bg-[#FAF7F2] rounded-xl border border-[#E5DFD3]">
                        <Bell className="w-7 h-7 mx-auto text-[#B8AF9E]" />
                        <div className="text-xs font-bold text-[#5C665E]">
                          {tr(language, 'ບໍ່ມີລາຍການແຈ້ງເຕືອນຄ້າງໃນຕອນນີ້', 'All caught up — no pending alerts')}
                        </div>
                        <div className="text-[10.5px] text-[#8C8476]">
                          {tr(
                            language,
                            'ເມື່ອມີອໍເດີ້ໃໝ່, ຈອງໂຕະ, ຄົວເຮັດແລ້ວ ຫຼື ສາງໃກ້ໝົດ ຈະຂຶ້ນບ່ອນນີ້',
                            'New orders, bookings, ready dishes & low stock appear here'
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {allNotifications.map((item) => {
                          const vis = getKindVisuals(item.kind);
                          const ItemIcon = vis.Icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                triggerJump(item.jump);
                                setPopoverOpen(false);
                              }}
                              className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer flex items-start gap-2.5 ${vis.card}`}
                            >
                              <div
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${vis.iconBg}`}
                              >
                                <ItemIcon className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-[11.5px] text-[#1A241E] truncate">
                                    {item.title}
                                  </span>
                                  {item.createdAtMs > 0 && (
                                    <span className="font-mono-num text-[10px] text-[#6B756D] shrink-0">
                                      {formatTimeHHMM(item.createdAtMs)}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-semibold text-[#3E4740] truncate">
                                  {item.subtitle}
                                </div>
                                {item.itemsLine && (
                                  <div className="text-[10.5px] text-[#5C665E] truncate mt-0.5">
                                    {item.itemsLine}
                                  </div>
                                )}
                              </div>
                              <ChevronRight className="w-4 h-4 text-[#6B756D] shrink-0 self-center" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {/* Master Switch */}
                    <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
                      <div className="min-w-0">
                        <div className="font-bold text-[#1A241E]">
                          {prefs.masterEnabled
                            ? tr(language, 'ເປີດສຽງແຈ້ງເຕືອນ', 'Alerts Sound ON')
                            : tr(language, 'ປິດສຽງທັງໝົດ', 'All Sounds Muted')}
                        </div>
                        <div className="text-[10.5px] text-[#6B756D]">
                          {tr(language, 'ຕັ້ງຄ່າສະເພາະເຄື່ອງນີ້', 'Saved on this device only')}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={prefs.masterEnabled}
                        onClick={handleToggleMaster}
                        className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                          prefs.masterEnabled ? 'bg-[#14532D]' : 'bg-stone-300'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            prefs.masterEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Per-Event Toggles */}
                    <div className={`space-y-2 ${!prefs.masterEnabled ? 'opacity-50' : ''}`}>
                      {/* New Order Incoming */}
                      <div className="p-2.5 rounded-xl border border-[#E5DFD3] bg-white space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 text-[#B45309] flex items-center justify-center shrink-0 mt-0.5">
                              <ChefHat className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-[#1A241E]">
                                {tr(language, 'ສຽງອໍເດີ້ໃໝ່ເຂົ້າ', 'New Order Alert')}
                              </div>
                              <div className="text-[10.5px] text-[#6B756D] leading-snug">
                                {tr(language, 'POS ສົ່ງຄົວ & ອໍເດີ້ອອນລາຍ', 'Kitchen tickets & online orders')}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={prefs.newOrderEnabled}
                            onClick={() => updatePrefs({ newOrderEnabled: !prefs.newOrderEnabled })}
                            className={`relative w-10 h-5.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                              prefs.newOrderEnabled ? 'bg-[#B45309]' : 'bg-stone-300'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                                prefs.newOrderEnabled ? 'translate-x-[18px]' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleTestNewOrder()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-200 bg-amber-50 text-[#92400E] hover:bg-amber-100 text-[10.5px] font-bold cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                            {tr(language, 'ທົດສອບສຽງຄົວ', 'Test Kitchen')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void unlockAudioContext(true).then(() =>
                                playOnlineOrderChime(prefs.volume).then((ok) => {
                                  if (ok) setAudioUnlocked(true);
                                })
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 text-[10.5px] font-bold cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                            {tr(language, 'ສຽງອອນລາຍ', 'Test Online')}
                          </button>
                        </div>
                      </div>

                      {/* New Table Reservation */}
                      <div className="p-2.5 rounded-xl border border-[#E5DFD3] bg-white space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-violet-50 border border-violet-200 text-violet-700 flex items-center justify-center shrink-0 mt-0.5">
                              <Calendar className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-[#1A241E]">
                                {tr(language, 'ສຽງຈອງໂຕະອອນລາຍ', 'Table Booking Alert')}
                              </div>
                              <div className="text-[10.5px] text-[#6B756D] leading-snug">
                                {tr(language, 'ແຈ້ງເມື່ອມີລູກຄ້າກົດຈອງໂຕະໃໝ່', 'Chimes when a new booking arrives')}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={prefs.reservationEnabled}
                            onClick={() => {
                              const nextVal = !prefs.reservationEnabled;
                              updatePrefs({ reservationEnabled: nextVal });
                              if (nextVal) {
                                void unlockAudioContext(true).then((ok) => {
                                  if (ok) setAudioUnlocked(true);
                                });
                              }
                            }}
                            className={`relative w-10 h-5.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                              prefs.reservationEnabled ? 'bg-violet-700' : 'bg-stone-300'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                                prefs.reservationEnabled ? 'translate-x-[18px]' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => void handleTestReservation()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100 text-[10.5px] font-bold cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                            {tr(language, 'ທົດສອບສຽງຈອງໂຕະ', 'Test Booking')}
                          </button>
                        </div>
                      </div>

                      {/* Menu Ready to Serve */}
                      <div className="p-2.5 rounded-xl border border-[#E5DFD3] bg-white space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0 mt-0.5">
                              <UtensilsCrossed className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-[#1A241E]">
                                {tr(language, 'ສຽງເມນູແລ້ວ ພ້ອມເສີບ', 'Ready-to-Serve Alert')}
                              </div>
                              <div className="text-[10.5px] text-[#6B756D] leading-snug">
                                {tr(language, 'ແຈ້ງເມື່ອຄົວ/ບາກົດ "ແລ້ວພ້ອມເສີບ"', 'Chimes when kitchen marks items ready')}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={prefs.readyToServeEnabled}
                            onClick={() =>
                              updatePrefs({ readyToServeEnabled: !prefs.readyToServeEnabled })
                            }
                            className={`relative w-10 h-5.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                              prefs.readyToServeEnabled ? 'bg-sky-600' : 'bg-stone-300'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                                prefs.readyToServeEnabled ? 'translate-x-[18px]' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => void handleTestReady()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 text-[10.5px] font-bold cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                            {tr(language, 'ທົດສອບສຽງພ້ອມເສີບ', 'Test Ready')}
                          </button>
                        </div>
                      </div>

                      {/* Volume Slider */}
                      <div className="px-2.5 py-2 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[#3E4740]">
                          <span>{tr(language, 'ລະດັບສຽງ', 'Volume')}</span>
                          <span className="font-mono-num font-bold text-[#14532D]">
                            {Math.round(prefs.volume * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={100}
                          step={5}
                          value={Math.round(prefs.volume * 100)}
                          onChange={(e) => updatePrefs({ volume: Number(e.target.value) / 100 })}
                          className="w-full accent-[#14532D] cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>,
          document.body
        )}

      {/* Floating Top-Right Alert Notification Banners via portal — click anywhere to jump to item */}
      {toasts.length > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed top-16 right-2.5 sm:right-5 z-[65] w-[330px] max-w-[calc(100vw-1.25rem)] space-y-2 pointer-events-none no-print">
            {toasts.map((t) => {
              const vis = getKindVisuals(t.kind);
              const Icon = vis.Icon;
              const isReady = t.kind === 'ready';
              const isOnline = t.kind === 'new_online';
              const isRes = t.kind === 'new_reservation';
              return (
                <div
                  key={t.id}
                  onClick={() => {
                    triggerJump(t.jump);
                    setToasts((prev) => prev.filter((x) => x.id !== t.id));
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      triggerJump(t.jump);
                      setToasts((prev) => prev.filter((x) => x.id !== t.id));
                    }
                  }}
                  className={`pointer-events-auto rounded-2xl border-l-4 border ${vis.border} shadow-xl p-3 flex items-start gap-2.5 cursor-pointer hover:brightness-[0.99] transition`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${vis.iconBg}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-[#1A241E] truncate">{t.title}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setToasts((prev) => prev.filter((x) => x.id !== t.id));
                        }}
                        className="p-0.5 rounded text-[#6B756D] hover:bg-[#FAF7F2] cursor-pointer shrink-0"
                        aria-label="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] font-semibold text-[#3E4740] truncate">
                      {t.subtitle}
                    </div>
                    {t.itemsLine && (
                      <div className="text-[10.5px] text-[#6B756D] truncate mt-0.5">
                        {t.itemsLine}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 mt-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-white ${vis.btn}`}
                      >
                        {t.jump.view === 'kds'
                          ? tr(language, 'ເບິ່ງໃນຈໍຄົວ', 'Open KDS')
                          : t.jump.view === 'inventory'
                          ? tr(language, 'ເບິ່ງໃນສາງ', 'Open Stock')
                          : tr(language, 'ກົດເບິ່ງລາຍການ', 'View Item')}
                        <ChevronRight className="w-3 h-3" />
                      </span>
                      {!t.muted && !audioUnlocked && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const ok = await unlockAudioContext(true);
                            if (ok) setAudioUnlocked(true);
                            const p = prefsRef.current;
                            if (isRes) void playReservationChime(p.volume);
                            else if (isOnline) void playOnlineOrderChime(p.volume);
                            else if (isReady) void playReadyToServeChime(p.volume);
                            else void playNewOrderChime(p.volume);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-[#92400E] text-[10px] font-bold hover:bg-amber-200 cursor-pointer"
                        >
                          <Volume2 className="w-3 h-3" />
                          {tr(language, 'ເປີດສຽງ', 'Play Sound')}
                        </button>
                      )}
                      {!t.muted && audioUnlocked && t.kind !== 'low_stock' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isReady) updatePrefs({ readyToServeEnabled: false });
                            else if (isRes) updatePrefs({ reservationEnabled: false });
                            else updatePrefs({ newOrderEnabled: false });
                          }}
                          className="inline-flex items-center gap-1 text-[10px] text-[#6B756D] hover:text-red-700 cursor-pointer"
                          title={tr(language, 'ປິດສຽງແຈ້ງເຕືອນປະເພດນີ້', 'Mute this alert type')}
                        >
                          <VolumeX className="w-3 h-3" />
                          {tr(language, 'ປິດສຽງນີ້', 'Mute')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};
