import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCheck,
  CheckCircle2,
  ChefHat,
  Clock,
  Eye,
  Flame,
  History,
  MapPin,
  Phone,
  Search,
  ShoppingBag,
  Truck,
  Wallet,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { KitchenTicket, OnlineOrder, ReservationStatus } from '../types/cafe';
import { convertFromBase, DEFAULT_EXCHANGE_RATES, formatMoney } from '../utils/cafeMath';
import {
  formatDateTimeShort,
  formatDateYYYYMMDD,
  formatIsoToDDMMYY,
  formatTimeHHMM,
  timestampToMs,
} from '../utils/csvHelper';
import { tr } from '../constants/i18n';

interface Props {
  onOpenTableInPos?: (tableId: string) => void;
  onOpenOrderInPos?: (orderId: string) => void;
  highlightOnlineOrderId?: string | null;
  highlightReservationId?: string | null;
  onClearHighlight?: () => void;
}

type MainTab = 'pending' | 'active' | 'history';
type TypeFilter = 'all' | 'orders' | 'reservations';

const ORDER_STATUS_META: Record<OnlineOrder['status'], { lo: string; en: string; cls: string }> = {
  received: {
    lo: 'ໃໝ່ · ລໍຖ້າຮັບ',
    en: 'New · Received',
    cls: 'bg-amber-50 border-amber-300 text-[#B45309]',
  },
  confirmed: {
    lo: 'ຮັບແລ້ວ · ລໍຖ້າຄົວ',
    en: 'Confirmed · Queued',
    cls: 'bg-sky-50 border-sky-200 text-sky-800',
  },
  preparing: {
    lo: 'ຄົວກຳລັງແຕ່ງ',
    en: 'Preparing in KDS',
    cls: 'bg-emerald-50 border-emerald-200 text-[#14532D]',
  },
  ready: {
    lo: 'ແຕ່ງສຳເລັດ ✓ · ພ້ອມຮັບ/ສົ່ງ',
    en: 'Cooked ✓ · Ready',
    cls: 'bg-[#14532D] border-[#14532D] text-white',
  },
  delivering: {
    lo: 'ກຳລັງຈັດສົ່ງ',
    en: 'Out for Delivery',
    cls: 'bg-sky-100 border-sky-300 text-sky-900',
  },
  completed: {
    lo: 'ອອກບິນສຳເລັດ ✓',
    en: 'Completed ✓',
    cls: 'bg-emerald-100 border-emerald-300 text-[#14532D]',
  },
  cancelled: {
    lo: 'ຍົກເລີກແລ້ວ',
    en: 'Cancelled',
    cls: 'bg-red-50 border-red-200 text-red-700',
  },
};

const RES_STATUS_META: Record<ReservationStatus, { lo: string; en: string; cls: string }> = {
  pending: { lo: 'ລໍຖ້າຢືນຢັນ', en: 'Pending', cls: 'bg-amber-500 border-amber-500 text-white' },
  confirmed: { lo: 'ຢືນຢັນແລ້ວ', en: 'Confirmed', cls: 'bg-violet-600 border-violet-600 text-white' },
  seated: { lo: 'ເຂົ້າໂຕະແລ້ວ', en: 'Seated', cls: 'bg-rose-600 border-rose-600 text-white' },
  completed: { lo: 'ສຳເລັດແລ້ວ ✓', en: 'Completed ✓', cls: 'bg-emerald-600 border-emerald-600 text-white' },
  cancelled: { lo: 'ຍົກເລີກແລ້ວ', en: 'Cancelled', cls: 'bg-red-50 border-red-200 text-red-700' },
};

/**
 * Pure read-only live status monitor for online orders & table reservations.
 * All confirmations, payment verifications, handover, and billing actions are
 * centralized inside POS → ອອນລາຍ / ຈອງ.
 */
export const OnlineOrdersView: React.FC<Props> = ({
  highlightOnlineOrderId,
  highlightReservationId,
  onClearHighlight,
}) => {
  const {
    language,
    activeBranchId,
    onlineOrders,
    kitchenTickets,
    reservations,
    tables,
    settings,
    displayCurrency,
  } = useCafe();

  const [mainTab, setMainTab] = useState<MainTab>('pending');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  // History filters
  const [histDate, setHistDate] = useState<string>('');
  const [histMonth, setHistMonth] = useState<string>(() => formatDateYYYYMMDD(Date.now()).slice(0, 7));
  const [histStatus, setHistStatus] = useState<'all' | 'completed' | 'cancelled'>('all');
  const [search, setSearch] = useState('');
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);

  useEffect(() => {
    const targetId = highlightOnlineOrderId || highlightReservationId;
    if (!targetId) return;

    if (highlightOnlineOrderId) {
      const ord = onlineOrders.find((o) => o.id === highlightOnlineOrderId);
      if (ord) {
        if (ord.status === 'received') setMainTab('pending');
        else if (ord.status === 'completed' || ord.status === 'cancelled') setMainTab('history');
        else setMainTab('active');
      }
    } else if (highlightReservationId) {
      const res = reservations.find((r) => r.id === highlightReservationId);
      if (res) {
        if (res.status === 'pending') setMainTab('pending');
        else if (res.status === 'completed' || res.status === 'cancelled') setMainTab('history');
        else setMainTab('active');
      }
    }
    setTypeFilter('all');
    setSearch('');
    setActiveHighlightId(targetId);
    onClearHighlight?.();

    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector(`[data-highlight-id="${targetId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    const clearTimer = window.setTimeout(() => {
      setActiveHighlightId((cur) => (cur === targetId ? null : cur));
    }, 3500);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightOnlineOrderId, highlightReservationId, onlineOrders, reservations, onClearHighlight]);

  const rates = settings?.exchangeRates || DEFAULT_EXCHANGE_RATES;
  const baseCurrency = settings?.baseCurrency || 'LAK';
  const formatDisp = (amt: number) =>
    formatMoney(convertFromBase(amt, displayCurrency, rates, baseCurrency), displayCurrency);

  const branchTables = useMemo(
    () => tables.filter((t) => t.branchId === activeBranchId),
    [tables, activeBranchId]
  );

  // Index KDS tickets by orderId and orderNumber for live status sync
  const ticketsByKey = useMemo(() => {
    const byOrderId = new Map<string, KitchenTicket[]>();
    const byOrderNum = new Map<string, KitchenTicket[]>();
    for (const tk of kitchenTickets) {
      if (tk.branchId !== activeBranchId) continue;
      const listId = byOrderId.get(tk.orderId) || [];
      listId.push(tk);
      byOrderId.set(tk.orderId, listId);
      const listNum = byOrderNum.get(tk.orderNumber) || [];
      listNum.push(tk);
      byOrderNum.set(tk.orderNumber, listNum);
    }
    return { byOrderId, byOrderNum };
  }, [kitchenTickets, activeBranchId]);

  const getLiveKdsState = (ord: OnlineOrder): 'none' | 'pending' | 'preparing' | 'ready' | 'served' => {
    const list =
      (ord.linkedOrderId ? ticketsByKey.byOrderId.get(ord.linkedOrderId) : undefined) ||
      ticketsByKey.byOrderNum.get(ord.orderNumber) ||
      [];
    if (list.length === 0) return 'none';
    if (list.every((t) => t.status === 'served')) return 'served';
    if (list.every((t) => t.status === 'ready' || t.status === 'served')) return 'ready';
    if (list.some((t) => t.status === 'preparing' || t.status === 'ready' || t.status === 'served')) {
      return 'preparing';
    }
    return 'pending';
  };

  const branchOrders = useMemo(
    () =>
      onlineOrders
        .filter((o) => o.branchId === activeBranchId)
        .slice()
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt)),
    [onlineOrders, activeBranchId]
  );

  const branchReservations = useMemo(
    () =>
      reservations
        .filter((r) => r.branchId === activeBranchId)
        .slice()
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)),
    [reservations, activeBranchId]
  );

  // Buckets
  const pendingOrders = useMemo(
    () => branchOrders.filter((o) => o.status === 'received'),
    [branchOrders]
  );
  const activeOrders = useMemo(
    () =>
      branchOrders.filter(
        (o) =>
          o.status === 'confirmed' ||
          o.status === 'preparing' ||
          o.status === 'ready' ||
          o.status === 'delivering'
      ),
    [branchOrders]
  );
  const historyOrdersAll = useMemo(
    () => branchOrders.filter((o) => o.status === 'completed' || o.status === 'cancelled'),
    [branchOrders]
  );

  const pendingRes = useMemo(
    () => branchReservations.filter((r) => r.status === 'pending'),
    [branchReservations]
  );
  const activeRes = useMemo(
    () => branchReservations.filter((r) => r.status === 'confirmed' || r.status === 'seated'),
    [branchReservations]
  );
  const historyResAll = useMemo(
    () => branchReservations.filter((r) => r.status === 'completed' || r.status === 'cancelled'),
    [branchReservations]
  );

  // Filtered lists for current tab
  const visibleOrders = useMemo(() => {
    if (typeFilter === 'reservations') return [];
    const q = search.trim().toLowerCase();
    const base =
      mainTab === 'pending'
        ? pendingOrders
        : mainTab === 'active'
        ? activeOrders
        : historyOrdersAll;

    return base.filter((o) => {
      if (mainTab === 'history') {
        if (histStatus !== 'all' && o.status !== histStatus) return false;
        const ms = timestampToMs(o.createdAt) || timestampToMs(o.updatedAt);
        const dayStr = ms > 0 ? formatDateYYYYMMDD(ms) : '';
        if (histDate && dayStr !== histDate) return false;
        if (!histDate && histMonth && !dayStr.startsWith(histMonth)) return false;
      }
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        (o.deliveryAddress || '').toLowerCase().includes(q)
      );
    });
  }, [typeFilter, mainTab, pendingOrders, activeOrders, historyOrdersAll, histStatus, histDate, histMonth, search]);

  const visibleRes = useMemo(() => {
    if (typeFilter === 'orders') return [];
    const q = search.trim().toLowerCase();
    const base =
      mainTab === 'pending' ? pendingRes : mainTab === 'active' ? activeRes : historyResAll;

    return base.filter((r) => {
      if (mainTab === 'history') {
        if (histStatus !== 'all' && r.status !== histStatus) return false;
        if (histDate && r.date !== histDate) return false;
        if (!histDate && histMonth && !r.date.startsWith(histMonth)) return false;
      }
      if (!q) return true;
      return (
        r.reservationNumber.toLowerCase().includes(q) ||
        r.guestName.toLowerCase().includes(q) ||
        r.guestPhone.toLowerCase().includes(q) ||
        r.tableCode.toLowerCase().includes(q) ||
        r.zone.toLowerCase().includes(q)
      );
    });
  }, [typeFilter, mainTab, pendingRes, activeRes, historyResAll, histStatus, histDate, histMonth, search]);

  const historyRevenue = useMemo(
    () =>
      visibleOrders
        .filter((o) => o.status === 'completed')
        .reduce((s, o) => s + (o.netTotal || 0), 0),
    [visibleOrders]
  );

  const pendingTotal = pendingOrders.length + pendingRes.length;
  const activeTotal = activeOrders.length + activeRes.length;
  const historyTotal = historyOrdersAll.length + historyResAll.length;
  const isEmpty = visibleOrders.length === 0 && visibleRes.length === 0;

  return (
    <div className="space-y-4">
      {/* Read-Only Monitor Banner */}
      <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-start sm:items-center gap-2.5 text-xs text-[#92400E]">
        <Eye className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5 sm:mt-0" />
        <div className="leading-relaxed">
          <strong className="font-bold text-[#78350F]">
            {tr(language, 'ໂໝດສະແດງສະຖານະຢ່າງດຽວ:', 'Read-Only Status Board:')}
          </strong>{' '}
          {tr(
            language,
            'ໜ້ານີ້ໃຊ້ຕິດຕາມສະຖານະສົດເທົ່ານັ້ນ (ບໍ່ສາມາດກົດປ່ຽນສະຖານະໄດ້). ກະລຸນາກົດຢືນຢັນ, ຮັບເງິນ, ຈັດສົ່ງ ແລະ ອອກບິນທຸກຂັ້ນຕອນຢູ່ແຖບ "ຂາຍໜ້າຮ້ານ (POS) → ອອນລາຍ / ຈອງ".',
            'This tab displays live status only. Perform all confirmations, payment verification, handover, and billing inside POS → Online / Book.'
          )}
        </div>
      </div>

      {/* Top Navigation & Filter Bar */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-2.5 sm:p-3.5 space-y-3">
        <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          {/* Main Status Tabs in single horizontal row */}
          <div className="flex flex-nowrap items-center gap-2 pt-2 pb-0.5 pr-1 shrink-0">
            {(
              [
                {
                  key: 'pending',
                  lo: 'ລໍຖ້າຮັບໃໝ່',
                  en: 'New / Pending',
                  count: pendingTotal,
                  accent: 'bg-[#B45309] text-white',
                },
                {
                  key: 'active',
                  lo: 'ກຳລັງດຳເນີນ / ຈອງແລ້ວ',
                  en: 'In Progress & Booked',
                  count: activeTotal,
                  accent: 'bg-sky-700 text-white',
                },
                {
                  key: 'history',
                  lo: 'ປະຫວັດ (ສຳເລັດ/ຍົກເລີກ)',
                  en: 'History',
                  count: historyTotal,
                  accent: 'bg-[#5C665E] text-white',
                },
              ] as const
            ).map((t) => {
              const active = mainTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setMainTab(t.key)}
                  className={`relative inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border whitespace-nowrap shrink-0 transition cursor-pointer ${
                    active
                      ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                      : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                  }`}
                >
                  {t.key === 'history' && <History className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />}
                  <span>{language === 'lo' ? t.lo : t.en}</span>
                  <span
                    className={`absolute -top-2 -right-1.5 min-w-[18px] sm:min-w-[20px] h-4 sm:h-5 px-1 sm:px-1.5 rounded-full font-mono-num text-[9.5px] sm:text-[10px] font-bold flex items-center justify-center shadow-sm border border-white ${
                      t.count > 0 ? t.accent : 'bg-stone-300 text-stone-700'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Type Filter */}
          <div className="inline-flex flex-nowrap rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-0.5 text-[11px] sm:text-xs font-semibold shrink-0">
            {(
              [
                { key: 'all', lo: 'ທັງໝົດ', en: 'All' },
                { key: 'orders', lo: 'ສັ່ງອາຫານ', en: 'Orders' },
                { key: 'reservations', lo: 'ຈອງໂຕະ', en: 'Tables' },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setTypeFilter(f.key)}
                className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap shrink-0 ${
                  typeFilter === f.key ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
                }`}
              >
                {language === 'lo' ? f.lo : f.en}
              </button>
            ))}
          </div>
        </div>

        {/* Search + History Date/Month Filters */}
        <div
          className={`grid gap-2.5 ${
            mainTab === 'history'
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
              : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          <div className={`relative ${mainTab === 'history' ? 'lg:col-span-2' : 'sm:col-span-2'}`}>
            <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr(
                language,
                'ຄົ້ນຫາເລກອໍເດີ້, ຊື່ລູກຄ້າ, ເບີໂທ, ໂຕະ...',
                'Search order #, name, phone, table...'
              )}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs focus:outline-none focus:border-[#14532D]"
            />
          </div>

          {mainTab === 'history' && (
            <>
              <input
                type="date"
                value={histDate}
                onChange={(e) => {
                  setHistDate(e.target.value);
                  if (e.target.value) setHistMonth('');
                }}
                aria-label={tr(language, 'ວັນທີ', 'Date')}
                className="px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num bg-white"
              />
              <input
                type="month"
                value={histMonth}
                onChange={(e) => {
                  setHistMonth(e.target.value);
                  if (e.target.value) setHistDate('');
                }}
                aria-label={tr(language, 'ເດືອນ', 'Month')}
                className="px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num bg-white"
              />
              <div className="flex gap-1.5">
                <select
                  value={histStatus}
                  onChange={(e) => setHistStatus(e.target.value as 'all' | 'completed' | 'cancelled')}
                  className="flex-1 px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
                >
                  <option value="all">{tr(language, 'ທຸກສະຖານະ', 'All Status')}</option>
                  <option value="completed">{tr(language, 'ສຳເລັດ', 'Completed')}</option>
                  <option value="cancelled">{tr(language, 'ຍົກເລີກ', 'Cancelled')}</option>
                </select>
                {(histDate || histMonth) && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistDate('');
                      setHistMonth('');
                    }}
                    className="px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-[11px] font-semibold text-[#5C665E] hover:bg-[#EFE9DD] cursor-pointer whitespace-nowrap"
                  >
                    {tr(language, 'ທັງໝົດ', 'Clear')}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {mainTab === 'history' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0EAE0] text-xs">
            <div className="text-[#5C665E]">
              {tr(language, 'ອໍເດີ້:', 'Orders:')}{' '}
              <strong className="font-mono-num text-[#1A241E]">{visibleOrders.length}</strong>
              {' · '}
              {tr(language, 'ຈອງໂຕະ:', 'Reservations:')}{' '}
              <strong className="font-mono-num text-[#1A241E]">{visibleRes.length}</strong>
            </div>
            <div className="font-semibold text-[#14532D]">
              {tr(language, 'ຍອດຂາຍອອນລາຍສຳເລັດ:', 'Completed Online Sales:')}{' '}
              <span className="font-mono-num text-sm font-bold">{formatDisp(historyRevenue)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      {isEmpty ? (
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-12 text-center text-sm text-[#6B756D]">
          <ShoppingBag className="w-10 h-10 mx-auto mb-2 text-[#B8AF9E]" />
          {mainTab === 'pending'
            ? tr(language, 'ບໍ່ມີອໍເດີ້ ຫຼື ການຈອງໂຕະໃໝ່ທີ່ລໍຖ້າຮັບ', 'No new online orders or reservations waiting')
            : mainTab === 'active'
            ? tr(language, 'ບໍ່ມີລາຍການທີ່ກຳລັງດຳເນີນ ຫຼື ລໍຖ້າສົ່ງ', 'No active orders or bookings right now')
            : tr(language, 'ບໍ່ພົບປະຫວັດຕາມເງື່ອນໄຂທີ່ເລືອກ', 'No history found for the selected filters')}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Online Food & Drink Orders (Read-Only Live Status Cards) */}
          {visibleOrders.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C665E] flex items-center gap-1.5 px-1">
                <ShoppingBag className="w-3.5 h-3.5 text-[#14532D]" />
                {tr(
                  language,
                  `ອໍເດີ້ສັ່ງອາຫານ & ເຄື່ອງດື່ມ (${visibleOrders.length})`,
                  `Food & Drink Orders (${visibleOrders.length})`
                )}
              </h3>
              <div className="online-orders-grid grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleOrders.map((ord) => {
                  const kdsState = getLiveKdsState(ord);
                  const kdsDone =
                    kdsState === 'ready' ||
                    kdsState === 'served' ||
                    ord.status === 'ready' ||
                    ord.status === 'delivering' ||
                    ord.status === 'completed';
                  const effectiveStatus: OnlineOrder['status'] =
                    ord.status === 'completed' || ord.status === 'cancelled' || ord.status === 'received'
                      ? ord.status
                      : ord.handedOver
                      ? 'delivering'
                      : kdsDone
                      ? 'ready'
                      : kdsState === 'preparing'
                      ? 'preparing'
                      : ord.status;
                  const stMeta = ORDER_STATUS_META[effectiveStatus] || ORDER_STATUS_META.received;
                  const createdMs = timestampToMs(ord.createdAt);
                  const isPaid = ord.paymentStatus === 'verified';
                  const isCancelled = ord.status === 'cancelled';

                  const steps = [
                    {
                      done: ord.status !== 'received' && !isCancelled,
                      lo: 'ຮັບອໍເດີ້',
                      en: 'Accepted',
                    },
                    {
                      done: kdsDone && !isCancelled,
                      active: !kdsDone && ord.status !== 'received' && !isCancelled,
                      lo: kdsDone
                        ? 'ພ້ອມຮັບ/ພ້ອມສົ່ງ ✓'
                        : kdsState === 'preparing'
                        ? 'ກຳລັງແຕ່ງ...'
                        : 'ລໍຖ້າຄົວ',
                      en: kdsDone ? 'Ready ✓' : 'Kitchen',
                    },
                    {
                      done: isPaid && !isCancelled,
                      lo: 'ຮັບເງິນແລ້ວ',
                      en: 'Paid',
                    },
                    {
                      done: Boolean(ord.handedOver || ord.status === 'completed') && !isCancelled,
                      lo: 'ຈັດສົ່ງສຳເລັດ',
                      en: 'Handed Over',
                    },
                    {
                      done: ord.status === 'completed',
                      active:
                        ord.status !== 'completed' &&
                        !isCancelled &&
                        kdsDone &&
                        (isPaid || Boolean(ord.handedOver)),
                      lo: ord.status === 'completed' ? 'ອອກບິນແລ້ວ ✓' : 'ປິດບິນ POS',
                      en: ord.status === 'completed' ? 'Billed ✓' : 'POS Bill',
                    },
                  ];

                  return (
                    <div
                      key={ord.id}
                      data-highlight-id={ord.id}
                      className={`bg-white border rounded-2xl p-4 flex flex-col justify-between gap-3 select-none transition ${
                        activeHighlightId === ord.id
                          ? 'border-amber-500 ring-4 ring-amber-300 shadow-lg'
                          : 'border-[#E5DFD3]'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2 border-b border-[#F0EAE0] pb-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono-num text-sm font-bold text-[#14532D]">
                                {ord.orderNumber}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E5DFD3] text-[10px] font-bold text-[#4B554E]">
                                {ord.orderType === 'pickup'
                                  ? tr(language, 'ມາຮັບເອງ', 'Pickup')
                                  : tr(language, 'ຈັດສົ່ງ', 'Delivery')}
                              </span>
                            </div>
                            <div className="text-xs font-semibold text-[#1A241E] mt-1 flex items-center gap-1.5 flex-wrap">
                              <span>{ord.customerName}</span>
                              <span className="inline-flex items-center gap-0.5 font-mono-num text-[#5C665E]">
                                <Phone className="w-3 h-3" />
                                {ord.customerPhone}
                              </span>
                            </div>
                            {ord.orderType === 'delivery' && (
                              <div className="text-xs text-[#6B756D] mt-0.5 flex items-start gap-1">
                                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#B45309]" />
                                <span>{ord.deliveryAddress || '-'}</span>
                              </div>
                            )}
                            {createdMs > 0 && (
                              <div className="text-[11px] font-mono-num text-[#8C8476] mt-0.5 flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatDateYYYYMMDD(createdMs)} · {formatTimeHHMM(createdMs)}
                              </div>
                            )}
                          </div>

                          <div className="text-right shrink-0 space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${stMeta.cls}`}
                            >
                              {effectiveStatus === 'ready' && <CheckCheck className="w-3.5 h-3.5" />}
                              {effectiveStatus === 'preparing' && <Flame className="w-3.5 h-3.5" />}
                              {effectiveStatus === 'confirmed' && <ChefHat className="w-3.5 h-3.5" />}
                              {effectiveStatus === 'delivering' && <Truck className="w-3.5 h-3.5" />}
                              {effectiveStatus === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                              {ord.handedOver && ord.status !== 'completed' && !isCancelled
                                ? isPaid
                                  ? tr(language, 'ຈັດສົ່ງສຳເລັດ · ລໍຖ້າອອກບິນ', 'Handed Over · Billing')
                                  : tr(language, 'ຈັດສົ່ງແລ້ວ · ລໍຖ້າຮັບເງິນ', 'Delivered · Awaiting Pay')
                                : language === 'lo'
                                ? stMeta.lo
                                : stMeta.en}
                            </span>
                            <div
                              className={`text-[11px] font-bold font-mono-num flex items-center justify-end gap-1 ${
                                isPaid ? 'text-[#14532D]' : 'text-[#B45309]'
                              }`}
                            >
                              <Wallet className="w-3 h-3" />
                              {ord.paymentMethod.toUpperCase()} ·{' '}
                              {isPaid
                                ? tr(language, 'ຢືນຢັນຮັບເງິນແລ້ວ ✓', 'Paid ✓')
                                : tr(language, 'ຍັງບໍ່ຮັບເງິນ', 'Unpaid')}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1 text-xs">
                          {ord.items.map((item) => (
                            <div key={item.lineId} className="flex justify-between gap-2">
                              <div className="min-w-0">
                                <strong className="font-mono-num">{item.qty}×</strong>{' '}
                                {language === 'lo' ? item.nameLo : item.name}
                                {item.note && (
                                  <span className="text-[11px] text-[#6B756D] ml-1">({item.note})</span>
                                )}
                              </div>
                              <span className="font-mono-num font-semibold shrink-0">
                                {formatDisp(item.lineTotal)}
                              </span>
                            </div>
                          ))}
                          {ord.note && (
                            <div className="text-[11px] text-[#B45309] bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 mt-1">
                              {tr(language, 'ໝາຍເຫດ:', 'Note:')} {ord.note}
                            </div>
                          )}
                          {ord.paymentReference && (
                            <div className="text-[11px] font-mono-num text-[#5C665E] pt-0.5">
                              Ref: {ord.paymentReference}
                            </div>
                          )}
                          <div className="flex justify-between font-bold text-sm pt-2 border-t border-[#F0EAE0]">
                            <span>{tr(language, 'ລວມທັງໝົດ', 'Total')}</span>
                            <span className="font-mono-num text-[#14532D]">{formatDisp(ord.netTotal)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Read-Only Live Progress Strip */}
                      <div className="pt-2.5 border-t border-[#F0EAE0] space-y-1.5">
                        {isCancelled ? (
                          <div className="text-[11px] font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                            {tr(language, 'ອໍເດີ້ນີ້ຖືກຍົກເລີກແລ້ວ', 'This order was cancelled')}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {steps.map((s, idx) => (
                              <span
                                key={idx}
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                                  s.done
                                    ? 'bg-emerald-50 border-emerald-300 text-[#14532D]'
                                    : s.active
                                    ? 'bg-amber-50 border-amber-300 text-[#B45309]'
                                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#8C8476]'
                                }`}
                              >
                                {language === 'lo' ? s.lo : s.en}
                              </span>
                            ))}
                          </div>
                        )}
                        {ord.status !== 'completed' && !isCancelled && (
                          <div className="text-[10px] text-[#6B756D]">
                            {tr(
                              language,
                              'ສະແດງສະຖານະເທົ່ານັ້ນ · ດຳເນີນການຢູ່ ຂາຍໜ້າຮ້ານ POS → ອອນລາຍ / ຈອງ',
                              'Display only · Manage inside POS → Online / Book'
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Online Table Reservations (Read-Only Live Status Cards) */}
          {visibleRes.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-violet-800 flex items-center gap-1.5 px-1">
                <Calendar className="w-3.5 h-3.5 text-violet-700" />
                {tr(
                  language,
                  `ລາຍການຈອງໂຕະອອນລາຍ (${visibleRes.length})`,
                  `Online Table Reservations (${visibleRes.length})`
                )}
              </h3>
              <div className="flex flex-wrap gap-2.5">
                {visibleRes.map((r) => {
                  const stMeta = RES_STATUS_META[r.status] || RES_STATUS_META.pending;
                  const matchedTbl = branchTables.find((t) => t.id === r.tableId);
                  const tblName = matchedTbl
                    ? language === 'lo'
                      ? matchedTbl.nameLo || matchedTbl.name
                      : matchedTbl.name
                    : r.tableName;
                  const zoneLabel = matchedTbl
                    ? language === 'lo'
                      ? matchedTbl.zoneLo || matchedTbl.zone
                      : matchedTbl.zone
                    : r.zone;
                  const preItems = r.preOrderItems || [];
                  const preTotal =
                    r.preOrderTotal ?? preItems.reduce((s, i) => s + i.lineTotal, 0);
                  const bookedStr = formatDateTimeShort(timestampToMs(r.createdAt));
                  const visitStr = `${formatIsoToDDMMYY(r.date)} - ${r.time}`;

                  return (
                    <div
                      key={r.id}
                      data-highlight-id={r.id}
                      className={`w-full sm:w-[228px] bg-violet-50/40 border-2 rounded-xl p-2.5 flex flex-col justify-between gap-2 select-none transition ${
                        activeHighlightId === r.id
                          ? 'border-amber-500 ring-4 ring-amber-300 shadow-lg'
                          : 'border-violet-300'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="space-y-0.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="font-mono-num text-xs font-extrabold text-violet-900 shrink-0">
                                {r.tableCode}
                              </span>
                              <span className="font-mono-num text-[10px] text-violet-700 truncate">
                                {r.reservationNumber}
                              </span>
                            </div>
                            <span
                              className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 leading-tight ${stMeta.cls}`}
                            >
                              {language === 'lo' ? stMeta.lo : stMeta.en}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#5C665E] truncate">
                            {tblName} · {zoneLabel}
                          </div>
                          <div className="text-xs font-bold text-[#1A241E] truncate pt-0.5">
                            {r.guestName}
                          </div>
                          <div className="text-[10.5px] font-mono-num text-[#4B554E] truncate">
                            <span className="font-semibold text-violet-900">
                              {r.guests} {tr(language, 'ຄົນ', 'ppl')}
                            </span>{' '}
                            · <span className="text-[#14532D] font-semibold">{r.guestPhone}</span>
                          </div>
                          <div className="pt-0.5 space-y-0.5 text-[10.5px] font-mono-num leading-tight">
                            {bookedStr && (
                              <div className="text-violet-800 font-semibold truncate">
                                {tr(language, 'ຈອງ', 'Book')} {bookedStr}
                              </div>
                            )}
                            <div className="text-violet-950 font-bold truncate">
                              {tr(language, 'ເຂົ້າ', 'Visit')} {visitStr}
                            </div>
                          </div>
                          {r.note && (
                            <div className="text-[10px] text-[#5C665E] bg-white border border-violet-200 rounded-md px-1.5 py-0.5 truncate mt-1">
                              {r.note}
                            </div>
                          )}
                        </div>

                        {preItems.length > 0 && (
                          <div className="bg-white border border-violet-200 rounded-lg px-2 py-1.5 space-y-0.5 text-[11px]">
                            <div className="text-[9.5px] font-bold uppercase text-violet-800">
                              {tr(
                                language,
                                `ເມນູສັ່ງລ່ວງໜ້າ (${preItems.length})`,
                                `Pre-ordered (${preItems.length})`
                              )}
                            </div>
                            {preItems.map((it) => (
                              <div key={it.lineId} className="flex justify-between gap-2 leading-snug">
                                <div className="min-w-0 truncate">
                                  <strong className="font-mono-num text-violet-900">
                                    {it.qty}×
                                  </strong>{' '}
                                  {language === 'lo' ? it.nameLo : it.name}
                                  {it.note && (
                                    <span className="text-[10px] text-[#6B756D] ml-1">
                                      ({it.note})
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono-num font-semibold shrink-0">
                                  {formatDisp(it.lineTotal)}
                                </span>
                              </div>
                            ))}
                            <div className="flex justify-between font-bold pt-0.5 border-t border-violet-100 text-violet-900">
                              <span>{tr(language, 'ລວມເມນູຈອງ', 'Subtotal')}</span>
                              <span className="font-mono-num">{formatDisp(preTotal)}</span>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="pt-1 border-t border-violet-200/80 text-[9.5px] text-violet-800/80 truncate">
                        {tr(
                          language,
                          'ຈັດການຢືນຢັນ/ເຂົ້າໂຕະ ຢູ່ POS → ອອນລາຍ / ຈອງ',
                          'Confirm / Seat inside POS → Online / Book'
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
