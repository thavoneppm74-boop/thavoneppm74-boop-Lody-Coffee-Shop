import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Printer,
  Send,
} from 'lucide-react';
import { labelStation, labelTableName } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { KitchenStation } from '../types/cafe';
import {
  formatDateDMY,
  formatDateTime,
  getTicketTimingInfo,
  parseReservationDateTimeMs,
} from '../utils/cafeMath';

export function KdsView() {
  const {
    lang,
    can,
    selectedBranchId,
    kitchenTickets,
    tableReservations,
    products,
    updateKitchenTicketStatus,
    fireReservationPreOrderToKitchen,
    setPrintModal,
  } = useCafe();
  const [stationFilter, setStationFilter] = useState<'all' | KitchenStation>('all');
  const [showCompleted, setShowCompleted] = useState(false);
  const [showFutureHolds, setShowFutureHolds] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const autoFiredResIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const scopedTickets = useMemo(() => {
    return kitchenTickets
      .filter((t) => selectedBranchId === 'all' || t.branchId === selectedBranchId)
      .filter((t) => (showCompleted ? t.status === 'ready' : t.status !== 'ready'));
  }, [kitchenTickets, selectedBranchId, showCompleted]);

  const tickets = useMemo(() => {
    return scopedTickets
      .filter((t) => stationFilter === 'all' || t.station === stationFilter)
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [scopedTickets, stationFilter]);

  // Held reservation pre-orders that do NOT yet have KDS tickets
  const heldReservationPreOrders = useMemo(() => {
    if (showCompleted) return [];
    const ticketOrderIds = new Set(kitchenTickets.map((t) => t.orderId));
    return tableReservations
      .filter((r) => selectedBranchId === 'all' || r.branchId === selectedBranchId)
      .filter((r) => (r.status === 'pending' || r.status === 'confirmed') && (r.preOrderItems?.length || 0) > 0)
      .filter((r) => !(r.linkedOrderId && ticketOrderIds.has(r.linkedOrderId)))
      .filter((r) =>
        stationFilter === 'all' ? true : (r.preOrderItems || []).some((it) => it.station === stationFilter),
      )
      .map((r) => {
        const schedMs = parseReservationDateTimeMs(r.date, r.time);
        const minsUntil = schedMs && schedMs > 0 ? Math.round((schedMs - nowMs) / 60000) : null;
        const leadMinutes = Math.max(5, Math.min(1440, Number(r.alertMinutesBefore ?? 60)));
        const isDueNow = minsUntil !== null && minsUntil <= leadMinutes;
        return { res: r, minsUntil, leadMinutes, isDueNow };
      })
      .sort((a, b) => {
        const aMs = parseReservationDateTimeMs(a.res.date, a.res.time) || a.res.createdAtMs;
        const bMs = parseReservationDateTimeMs(b.res.date, b.res.time) || b.res.createdAtMs;
        return aMs - bMs;
      });
  }, [kitchenTickets, nowMs, selectedBranchId, showCompleted, stationFilter, tableReservations]);

  const dueReservationPreOrders = useMemo(
    () => heldReservationPreOrders.filter((x) => x.isDueNow),
    [heldReservationPreOrders],
  );

  const futureReservationHolds = useMemo(
    () => heldReservationPreOrders.filter((x) => !x.isDueNow),
    [heldReservationPreOrders],
  );

  // Auto-fire confirmed reservation pre-orders into KDS once arrival enters alertMinutesBefore window
  useEffect(() => {
    if (!(can('kds', 'edit') || can('tables', 'edit'))) return;
    for (const entry of dueReservationPreOrders) {
      if (entry.res.status !== 'confirmed') continue;
      if (autoFiredResIdsRef.current.has(entry.res.id)) continue;
      autoFiredResIdsRef.current.add(entry.res.id);
      void fireReservationPreOrderToKitchen(entry.res);
    }
  }, [can, dueReservationPreOrders, fireReservationPreOrderToKitchen]);

  const stationSummaries = useMemo(() => {
    const result: Record<
      'all' | KitchenStation,
      { ticketCount: number; totalQty: number; byItem: { label: string; qty: number }[] }
    > = {
      all: { ticketCount: 0, totalQty: 0, byItem: [] },
      kitchen: { ticketCount: 0, totalQty: 0, byItem: [] },
      bar: { ticketCount: 0, totalQty: 0, byItem: [] },
      dessert: { ticketCount: 0, totalQty: 0, byItem: [] },
    };

    const itemMaps: Record<KitchenStation, Map<string, number>> = {
      kitchen: new Map(),
      bar: new Map(),
      dessert: new Map(),
    };

    for (const t of scopedTickets) {
      const ticketQty = t.items.reduce((sum, it) => sum + (it.qty || 0), 0);
      result.all.ticketCount += 1;
      result.all.totalQty += ticketQty;
      result[t.station].ticketCount += 1;
      result[t.station].totalQty += ticketQty;

      const map = itemMaps[t.station];
      for (const it of t.items) {
        const label = (lang === 'lo' ? it.nameLo || it.name : it.name || it.nameLo).trim();
        map.set(label, (map.get(label) || 0) + (it.qty || 0));
      }
    }

    (['kitchen', 'bar', 'dessert'] as const).forEach((st) => {
      result[st].byItem = Array.from(itemMaps[st].entries())
        .map(([label, qty]) => ({ label, qty }))
        .sort((a, b) => b.qty - a.qty || a.label.localeCompare(b.label));
    });

    return result;
  }, [lang, scopedTickets]);

  const overdueActiveCount = useMemo(() => {
    return kitchenTickets
      .filter((t) => selectedBranchId === 'all' || t.branchId === selectedBranchId)
      .filter((t) => t.status !== 'ready')
      .filter((t) => getTicketTimingInfo(t, products, nowMs).isOverdue).length;
  }, [kitchenTickets, nowMs, products, selectedBranchId]);

  const oneHourPrepAlerts = useMemo(() => {
    const ticketAlerts = kitchenTickets
      .filter((t) => selectedBranchId === 'all' || t.branchId === selectedBranchId)
      .filter((t) => t.status === 'pending')
      .map((t) => ({ ticket: t, info: getTicketTimingInfo(t, products, nowMs) }))
      .filter((x) => x.info.isWithinOneHourAlert);

    return {
      ticketAlerts,
      pendingResAlerts: dueReservationPreOrders,
      total: ticketAlerts.length + dueReservationPreOrders.length,
    };
  }, [dueReservationPreOrders, kitchenTickets, nowMs, products, selectedBranchId]);

  const stationLabel = (s: KitchenStation) => {
    if (s === 'kitchen') return lang === 'lo' ? 'ຄົວອາຫານ' : 'Hot Kitchen';
    if (s === 'bar') return lang === 'lo' ? 'ບາກາເຟ ແລະ ເຄື່ອງດື່ມ' : 'Coffee & Bar';
    return lang === 'lo' ? 'ຂອງຫວານ ແລະ ເບເກີຣີ' : 'Desserts & Bakery';
  };

  const visibleSummaryStations: KitchenStation[] =
    stationFilter === 'all' ? ['kitchen', 'bar', 'dessert'] : [stationFilter];

  return (
    <div className="space-y-5">
      {oneHourPrepAlerts.total > 0 && (
        <div className="bg-amber-50 border-2 border-amber-400 rounded-xl px-4 py-3 flex items-start gap-3 text-amber-950 shadow-xs">
          <Bell className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
          <div className="text-xs space-y-2 flex-1">
            <div className="font-bold text-sm">
              {lang === 'lo'
                ? `🔔 ເຖິງເວລາແຈ້ງເຕືອນປຸງແຕ່ງອາຫານໂຕະຈອງລ່ວງໜ້າ (${oneHourPrepAlerts.total} ລາຍການ)`
                : `🔔 Advance Reservation Prep Window Alert (${oneHourPrepAlerts.total} pre-order(s) due for prep)`}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              {oneHourPrepAlerts.ticketAlerts.map(({ ticket, info }) => (
                <span key={ticket.id} className="px-2 py-1 rounded bg-white border border-amber-300">
                  {labelTableName(lang, ticket.tableName)} · {ticket.reservationTime || ''} (
                  {info.minsUntilArrival > 0
                    ? lang === 'lo'
                      ? `ອີກ ${info.minsUntilArrival} ນາທີ · ກ່ອນ ${info.leadMinutes} ນທ`
                      : `in ${info.minsUntilArrival}m · ${info.leadMinutes}m window`
                    : lang === 'lo'
                      ? 'ຮອດເວລາແລ້ວ'
                      : 'Now'}
                  )
                </span>
              ))}
              {oneHourPrepAlerts.pendingResAlerts.map(({ res, minsUntil, leadMinutes }) => (
                <div
                  key={res.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-white border border-amber-300"
                >
                  <span>
                    {labelTableName(lang, res.tableName)} ({res.guestName}) · {res.time} (
                    {minsUntil !== null && minsUntil > 0
                      ? lang === 'lo'
                        ? `ອີກ ${minsUntil} ນທ · ກ່ອນ ${leadMinutes} ນທ`
                        : `in ${minsUntil}m`
                      : lang === 'lo'
                        ? 'ຮອດເວລາແລ້ວ'
                        : 'Now'}
                    )
                  </span>
                  {(can('kds', 'edit') || can('tables', 'edit')) && (
                    <button
                      type="button"
                      onClick={() => void fireReservationPreOrderToKitchen(res)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>{lang === 'lo' ? 'ສົ່ງເຂົ້າຄົວດຽວນີ້' : 'Send Now'}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {overdueActiveCount > 0 && (
        <div className="bg-red-50 border border-red-300 rounded-xl px-4 py-3 flex items-center gap-3 text-red-900">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
          <div className="text-xs font-bold">
            {lang === 'lo'
              ? `⏰ ແຈ້ງເຕືອນຄົວ/ບາ: ມີ ${overdueActiveCount} ອໍເດີກາຍເວລາປຸງແຕ່ງຄາດໝາຍແລ້ວ! ກະລຸນາກວດສອບສົ່ງອອກ ແລະ ກົດ "ສຳເລັດ / ພ້ອມເສີບ" ໃຫ້ລູກຄ້າ.`
              : `⏰ Kitchen/Bar Alert: ${overdueActiveCount} ticket(s) exceeded expected prep time! Please serve and mark Ready.`}
          </div>
        </div>
      )}

      {/* Station Tabs with Total Item Quantity Badges */}
      <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {(['all', 'kitchen', 'bar', 'dessert'] as const).map((st) => {
            const count = stationSummaries[st].totalQty;
            const active = stationFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStationFilter(st)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  active ? 'bg-[#14532D] text-white' : 'bg-[#FAF7F2] text-[#526056] hover:text-[#1A241E]'
                }`}
              >
                <span>{st === 'all' ? (lang === 'lo' ? 'ທຸກສະຖານີ' : 'All Stations') : stationLabel(st)}</span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono-num text-[11px] font-bold ${
                    active
                      ? 'bg-white text-[#14532D]'
                      : count > 0
                        ? 'bg-[#14532D] text-white'
                        : 'bg-[#E5DFD3] text-[#526056]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowCompleted(!showCompleted)}
          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
            showCompleted
              ? 'bg-[#14532D] border-[#14532D] text-white'
              : 'bg-white border-[#E5DFD3] text-[#1A241E]'
          }`}
        >
          {showCompleted
            ? lang === 'lo'
              ? 'ກຳລັງເບິ່ງ: ສຳເລັດແລ້ວ'
              : 'Viewing: Ready'
            : lang === 'lo'
              ? 'ສະແດງລາຍການທີ່ສຳເລັດ'
              : 'Show Completed'}
        </button>
      </div>

      {/* Station Total Summary Boxes (Top Counter + Aggregated Item Quantities) */}
      <div className={`grid grid-cols-1 ${visibleSummaryStations.length > 1 ? 'md:grid-cols-3' : ''} gap-4`}>
        {visibleSummaryStations.map((st) => {
          const sum = stationSummaries[st];
          return (
            <div key={st} className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#FAF7F2] border-b border-[#E5DFD3] flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#1A241E]">{stationLabel(st)}</div>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-[#14532D] text-white font-mono-num text-xs font-bold">
                    {lang === 'lo' ? `ລວມ ${sum.totalQty}` : `Total ${sum.totalQty}`}
                  </span>
                  <span className="text-[11px] font-mono-num text-[#526056]">
                    ({sum.ticketCount} {lang === 'lo' ? 'ບິນ' : 'tickets'})
                  </span>
                </div>
              </div>
              <div className="p-3">
                {sum.byItem.length === 0 ? (
                  <div className="text-xs text-[#526056] text-center py-1">
                    {lang === 'lo' ? 'ບໍ່ມີລາຍການ' : 'No items'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {sum.byItem.map((entry) => (
                      <div
                        key={entry.label}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] text-xs"
                      >
                        <span className="font-mono-num font-bold text-[#14532D]">{entry.qty}x</span>
                        <span className="font-medium text-[#1A241E]">{entry.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Calm Collapsible Future Reservation Holds (Waiting until alertMinutesBefore window) */}
      {futureReservationHolds.length > 0 && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowFutureHolds((v) => !v)}
            className="w-full px-4 py-2.5 bg-[#FAF7F2] flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#F3EDE2]"
          >
            <span className="text-xs font-bold text-[#1A241E] inline-flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#14532D]" />
              <span>
                {lang === 'lo'
                  ? `📅 ລາຍການຈອງລ່ວງໜ້າ (ລໍຖ້າເຖິງເວລາປຸງແຕ່ງ: ${futureReservationHolds.length})`
                  : `📅 Advance Reservations Held for Future Time (${futureReservationHolds.length})`}
              </span>
            </span>
            {showFutureHolds ? (
              <ChevronUp className="w-4 h-4 text-[#526056]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#526056]" />
            )}
          </button>

          {showFutureHolds && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 border-t border-[#E5DFD3]">
              {futureReservationHolds.map(({ res: r, minsUntil, leadMinutes }) => {
                const filteredItems = (r.preOrderItems || []).filter(
                  (it) => stationFilter === 'all' || it.station === stationFilter,
                );
                return (
                  <div key={r.id} className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-mono-num font-bold text-[#14532D]">
                          {r.reservationNumber} · {labelTableName(lang, r.tableName)}
                        </div>
                        <div className="text-xs font-bold text-[#1A241E]">
                          👤 {r.guestName} · 👥 {r.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[#526056] text-[10px] font-bold">
                        {r.status === 'confirmed'
                          ? lang === 'lo'
                            ? 'ຢືນຢັນແລ້ວ'
                            : 'Confirmed'
                          : lang === 'lo'
                            ? 'ລໍຖ້າຢືນຢັນ'
                            : 'Pending'}
                      </span>
                    </div>

                    <div className="text-[11px] font-mono-num text-[#526056] space-y-0.5">
                      <div>🕒 {lang === 'lo' ? 'ສັ່ງຈອງ:' : 'Booked:'} {formatDateTime(r.createdAtMs, lang)}</div>
                      <div className="text-[#1A241E] font-bold">
                        📅 {lang === 'lo' ? 'ເຂົ້າກິນ:' : 'Dining:'} {formatDateDMY(r.date)} · {r.time}
                      </div>
                    </div>

                    <div className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-[#E5DFD3] text-[#526056]">
                      {lang === 'lo'
                        ? `⏳ ຈະແຈ້ງຄົວກ່ອນ ${leadMinutes} ນທ${minsUntil && minsUntil > 0 ? ` (ອີກ ${minsUntil} ນທ)` : ''}`
                        : `⏳ Alerts ${leadMinutes}m prior${minsUntil && minsUntil > 0 ? ` (in ${minsUntil}m)` : ''}`}
                    </div>

                    <div className="border-t border-[#E5DFD3] pt-2 space-y-1">
                      {filteredItems.map((it) => (
                        <div key={it.lineId} className="text-xs flex items-center justify-between">
                          <span>
                            <strong className="font-mono-num text-[#14532D]">{it.qty}x</strong>{' '}
                            {lang === 'lo' ? it.nameLo : it.name}
                          </span>
                          <span className="text-[10px] text-[#526056] uppercase">{labelStation(lang, it.station)}</span>
                        </div>
                      ))}
                    </div>

                    {(can('kds', 'edit') || can('tables', 'edit')) && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => void fireReservationPreOrderToKitchen(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>{lang === 'lo' ? 'ສົ່ງເຂົ້າຄົວກ່ອນເວລາ' : 'Send to KDS Early'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tickets.length === 0 ? (
        <div className="bg-white border border-[#E5DFD3] rounded-xl p-12 text-center text-sm text-[#526056]">
          {lang === 'lo' ? 'ບໍ່ມີອໍເດີຄ້າງໃນສະຖານີນີ້' : 'No tickets in this station queue.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tickets.map((t) => {
            const timing = getTicketTimingInfo(t, products, nowMs);
            const totalTicketQty = t.items.reduce((s, it) => s + (it.qty || 0), 0);
            return (
              <div
                key={t.id}
                className={`bg-white border rounded-xl overflow-hidden flex flex-col ${
                  timing.isOverdue
                    ? 'border-red-400 ring-1 ring-red-200'
                    : timing.isWithinOneHourAlert
                      ? 'border-amber-400 ring-1 ring-amber-200'
                      : 'border-[#E5DFD3]'
                }`}
              >
                <div
                  className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
                    timing.isOverdue
                      ? 'bg-red-50 border-red-200'
                      : timing.isWithinOneHourAlert
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-[#FAF7F2] border-[#E5DFD3]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-mono-num font-bold text-[#14532D] flex items-center gap-1.5 flex-wrap">
                      <span>
                        {t.ticketNumber} · {t.orderNumber}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#14532D] text-white text-[10px] font-bold font-mono-num">
                        {lang === 'lo' ? `ລວມ ${totalTicketQty}` : `${totalTicketQty} items`}
                      </span>
                      {t.items.some((it) => it.isAddOn) && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          {lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'Add-on'}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-[#1A241E]">{labelTableName(lang, t.tableName)}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-semibold uppercase text-[#526056]">{labelStation(lang, t.station)}</div>
                    <div
                      className={`text-xs font-mono-num font-bold flex items-center justify-end gap-1 ${
                        timing.isOverdue
                          ? 'text-red-700'
                          : timing.isWaitingFutureWindow
                            ? 'text-indigo-700'
                            : 'text-amber-700'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {timing.isScheduled && timing.isWaitingFutureWindow
                        ? lang === 'lo'
                          ? `ລ່ວງໜ້າ (${timing.minsUntilArrival} ນ.)`
                          : `Sched (${timing.minsUntilArrival}m)`
                        : lang === 'lo'
                          ? `${timing.minsAgo}/${timing.expectedMins} ນາທີ`
                          : `${timing.minsAgo}/${timing.expectedMins}m`}
                    </div>
                  </div>
                </div>

                {timing.isScheduled && (
                  <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-200 text-[11px] space-y-0.5 font-mono-num">
                    <div className="text-[#526056]">
                      🕒 {lang === 'lo' ? 'ວັນທີຈອງ:' : 'Booked:'}{' '}
                      {formatDateTime(t.bookedAtMs || t.createdAtMs, lang)}
                    </div>
                    <div className="text-indigo-950 font-bold">
                      📅 {lang === 'lo' ? 'ເຂົ້າມາກິນ:' : 'Dining:'}{' '}
                      {t.reservationDate ? formatDateDMY(t.reservationDate) : ''}{' '}
                      {t.reservationTime || ''}
                      {t.guestCount ? ` · 👥 ${t.guestCount}` : ''}
                    </div>
                  </div>
                )}

                {timing.isWithinOneHourAlert && (
                  <div className="px-4 py-1.5 bg-amber-500 text-white text-[11px] font-bold flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'lo'
                        ? `🔔 ໃກ້ຮອດເວລາຈອງ (${timing.minsUntilArrival > 0 ? `ອີກ ${timing.minsUntilArrival} ນາທີ` : 'ຮອດເວລາແລ້ວ'} · ກ່ອນ ${timing.leadMinutes} ນທ) — ຄວນເລີ່ມປຸງແຕ່ງ!`
                        : `🔔 Reservation ${timing.leadMinutes}m alert — Start Preparing!`}
                    </span>
                  </div>
                )}

                {timing.isWaitingFutureWindow && (
                  <div className="px-4 py-1.5 bg-indigo-100 text-indigo-950 text-[11px] font-semibold">
                    {lang === 'lo'
                      ? `⏳ ບັນທຶກໄວ້ລ່ວງໜ້າ — ຈະແຈ້ງເຕືອນເລີ່ມປຸງແຕ່ງກ່ອນ ${timing.leadMinutes} ນາທີ`
                      : `⏳ Held until ${timing.leadMinutes} minutes before reservation time`}
                  </div>
                )}

                {timing.isOverdue && (
                  <div className="px-4 py-1.5 bg-red-600 text-white text-[11px] font-bold flex items-center justify-between">
                    <span>
                      {lang === 'lo'
                        ? `⏰ ກາຍເວລາຄາດໝາຍ (+${timing.minsAgo - timing.expectedMins} ນາທີ) — ຢ່າລືມກົດສົ່ງອອກ!`
                        : `⏰ Overdue (+${timing.minsAgo - timing.expectedMins}m) — Remember to mark Ready!`}
                    </span>
                  </div>
                )}

                <div className="p-4 flex-1 space-y-2.5">
                  {t.items.map((it, idx) => (
                    <div key={idx} className="border-b border-[#E5DFD3]/60 pb-2 last:border-0 last:pb-0">
                      <div className="text-sm font-bold text-[#1A241E] flex items-center gap-1.5 flex-wrap">
                        <span>
                          <span className="font-mono-num text-[#14532D] mr-1.5">{it.qty}x</span>
                          {lang === 'lo' ? it.nameLo : it.name}
                        </span>
                        {it.isAddOn && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                            {lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'Add-on'}
                          </span>
                        )}
                      </div>
                      {it.modifiersText && <div className="text-xs text-[#526056] pl-5">+ {it.modifiersText}</div>}
                      {it.note && <div className="text-xs text-amber-700 font-semibold pl-5">* {it.note}</div>}
                    </div>
                  ))}
                </div>

                <div className="px-4 py-3 border-t border-[#E5DFD3] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateKitchenTicketStatus(t, t.status, true);
                      setPrintModal({
                        kind: 'kitchen_ticket',
                        title: `${labelStation(lang, t.station)} · ${t.ticketNumber}`,
                        ticket: t,
                      });
                    }}
                    className="px-3 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold text-[#1A241E] hover:bg-[#FAF7F2] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{t.printed ? (lang === 'lo' ? 'ພິມແລ້ວ' : 'Reprinted') : lang === 'lo' ? 'ພິມໃບອໍເດີ' : 'Print Ticket'}</span>
                  </button>

                  {t.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void updateKitchenTicketStatus(t, 'preparing')}
                        className="flex-1 py-2 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
                      >
                        {lang === 'lo' ? 'ເລີ່ມປຸງແຕ່ງ' : 'Start'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateKitchenTicketStatus(t, 'ready')}
                        className="flex-1 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ພ້ອມເສີບ' : 'Ready'}</span>
                      </button>
                    </>
                  )}

                  {t.status === 'preparing' && (
                    <button
                      type="button"
                      onClick={() => void updateKitchenTicketStatus(t, 'ready')}
                      className="flex-1 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{lang === 'lo' ? 'ສຳເລັດ / ພ້ອມເສີບ' : 'Mark Ready'}</span>
                    </button>
                  )}

                  {t.status === 'ready' && (
                    <span className="text-xs font-bold text-[#15803D]">
                      {lang === 'lo' ? 'ສຳເລັດແລ້ວ' : 'Completed'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

