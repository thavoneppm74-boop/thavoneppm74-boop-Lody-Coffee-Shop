import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Globe,
  Lock,
  MapPin,
  Phone,
  Printer,
  Send,
  ShoppingBag,
  Truck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  labelOnlineOrderStatus,
  labelOrderType,
  labelPaymentMethod,
  labelPaymentStatus,
  labelReservationStatus,
  labelTableName,
  labelTableZone,
} from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { OnlineOrder, OnlineOrderStatus, Order, TableReservation } from '../types/cafe';
import { formatDateDMY, formatDateTime, formatMoney, parseReservationDateTimeMs } from '../utils/cafeMath';
import { DeliveryPaymentGuardModal } from './DeliveryPaymentGuardModal';

const FLOW: OnlineOrderStatus[] = ['received', 'confirmed', 'preparing', 'ready', 'delivering', 'completed'];

export function OnlineOrdersView() {
  const {
    lang,
    can,
    selectedBranchId,
    branches,
    orders,
    onlineOrders,
    tableReservations,
    kitchenTickets,
    settings,
    updateOnlineOrderStatus,
    updateTableReservationStatus,
    fireReservationPreOrderToKitchen,
    prepareReservationOrder,
    openTableInPos,
    setAppSurface,
    setPrintModal,
  } = useCafe();
  const canManage = can('online_orders', 'edit') || can('online_orders', 'approve');
  const canManageTables = canManage || can('tables', 'edit') || can('pos', 'create');
  const [filter, setFilter] = useState<'active' | 'completed' | 'all'>('active');
  const [paymentGuard, setPaymentGuard] = useState<{ order: OnlineOrder; targetStatus: OnlineOrderStatus } | null>(null);

  const branchOrders = useMemo(
    () =>
      onlineOrders
        .filter((o) => selectedBranchId === 'all' || o.branchId === selectedBranchId)
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [onlineOrders, selectedBranchId],
  );

  const branchReservations = useMemo(
    () =>
      tableReservations
        .filter((r) => selectedBranchId === 'all' || r.branchId === selectedBranchId)
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [selectedBranchId, tableReservations],
  );

  const filterCounts = useMemo(() => {
    const activeOrders = branchOrders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled').length;
    const activeRes = branchReservations.filter((r) => r.status !== 'completed' && r.status !== 'cancelled').length;
    const doneOrders = branchOrders.filter((o) => o.status === 'completed' || o.status === 'cancelled').length;
    const doneRes = branchReservations.filter((r) => r.status === 'completed' || r.status === 'cancelled').length;
    return {
      active: activeOrders + activeRes,
      completed: doneOrders + doneRes,
      all: branchOrders.length + branchReservations.length,
    };
  }, [branchOrders, branchReservations]);

  const visibleOrders = useMemo(() => {
    return branchOrders.filter((o) => {
      if (filter === 'active') return o.status !== 'completed' && o.status !== 'cancelled';
      if (filter === 'completed') return o.status === 'completed' || o.status === 'cancelled';
      return true;
    });
  }, [branchOrders, filter]);

  const visibleReservations = useMemo(() => {
    return branchReservations.filter((r) => {
      if (filter === 'active') return r.status !== 'completed' && r.status !== 'cancelled';
      if (filter === 'completed') return r.status === 'completed' || r.status === 'cancelled';
      return true;
    });
  }, [branchReservations, filter]);

  const nextStatusOf = (curr: OnlineOrderStatus, orderType: 'pickup' | 'delivery'): OnlineOrderStatus | null => {
    if (curr === 'received') return 'confirmed';
    if (curr === 'confirmed') return 'preparing';
    if (curr === 'preparing') return 'ready';
    if (curr === 'ready') return orderType === 'delivery' ? 'delivering' : 'completed';
    if (curr === 'delivering') return 'completed';
    return null;
  };

  const handleAdvanceStatus = (ord: OnlineOrder, targetStatus: OnlineOrderStatus) => {
    const linkedPos = ord.linkedOrderId ? orders.find((o) => o.id === ord.linkedOrderId) : undefined;
    const isPaidOrVerified = ord.paymentStatus === 'verified' || linkedPos?.paymentStatus === 'paid';
    if ((targetStatus === 'delivering' || targetStatus === 'completed') && !isPaidOrVerified) {
      setPaymentGuard({ order: ord, targetStatus });
      return;
    }
    void updateOnlineOrderStatus(ord, targetStatus);
  };

  const printOnlineReceipt = (ord: OnlineOrder) => {
    const linked = ord.linkedOrderId ? orders.find((o) => o.id === ord.linkedOrderId) : undefined;
    const isVerified = ord.paymentStatus === 'verified';
    const orderObj: Order = linked || {
      id: ord.id,
      orderNumber: ord.orderNumber,
      branchId: ord.branchId,
      source: 'online',
      orderType: ord.orderType === 'delivery' ? 'delivery' : 'takeaway',
      customerName: ord.customerName,
      customerPhone: ord.customerPhone,
      items: ord.items,
      currency: ord.currency,
      exchangeRatesSnapshot: { ...settings.exchangeRates },
      subtotal: ord.subtotal,
      discountAmount: 0,
      serviceChargeAmount: 0,
      taxAmount: 0,
      netTotal: ord.netTotal,
      paidAmount: isVerified ? ord.netTotal : 0,
      dueAmount: isVerified ? 0 : ord.netTotal,
      cogsCost: 0,
      status: ord.status === 'completed' ? 'completed' : ord.status === 'cancelled' ? 'cancelled' : 'sent',
      paymentStatus: isVerified ? 'paid' : 'unpaid',
      createdByUid: 'online',
      createdAtMs: ord.createdAtMs,
    };
    setPrintModal({
      kind: 'receipt',
      title: `${lang === 'lo' ? 'ໃບບິນອອນລາຍ' : 'Online Receipt'} · ${ord.orderNumber}`,
      order: orderObj,
    });
  };

  const renderReservationCard = (res: TableReservation) => {
    const branch = branches.find((b) => b.id === res.branchId);
    const scheduledMs = parseReservationDateTimeMs(res.date, res.time);
    const isBeforeScheduledTime = Boolean(scheduledMs && Date.now() < scheduledMs);
    const hasPreOrder = (res.preOrderItems?.length || 0) > 0;
    const hasKdsTicket = Boolean(
      res.linkedOrderId && kitchenTickets.some((t) => t.orderId === res.linkedOrderId || t.reservationId === res.id),
    );
    const isActiveRes = res.status !== 'completed' && res.status !== 'cancelled';

    return (
      <div
        key={res.id}
        className={`border rounded-xl p-4 space-y-3 border-l-4 ${
          res.status === 'pending'
            ? 'border-amber-300 border-l-amber-500 bg-amber-50/45'
            : res.status === 'confirmed' || res.status === 'seated'
              ? 'border-indigo-300 border-l-indigo-600 bg-indigo-50/35'
              : 'border-[#E5DFD3] border-l-[#526056] bg-white'
        }`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#E5DFD3] pb-2.5">
          <div>
            <div className="flex items-center flex-wrap gap-1.5">
              <span className="font-mono-num font-bold text-sm text-[#14532D]">{res.reservationNumber}</span>
              <span className="px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[11px] font-bold text-[#1A241E]">
                {res.tableCode} · {labelTableName(lang, res.tableName)}
              </span>
              <span className="text-[11px] text-[#526056]">{labelTableZone(lang, res.zone)}</span>
              {branch && (
                <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] font-semibold text-[#526056]">
                  {lang === 'lo' ? branch.nameLo : branch.name}
                </span>
              )}
            </div>
            <div className="text-xs font-bold text-[#1A241E] mt-1">
              {res.guestName} · <span className="font-mono-num text-[#526056]">{res.guestPhone}</span>
            </div>
            <div className="text-[11px] text-[#526056] font-mono-num">
              {lang === 'lo' ? 'ສົ່ງຄຳຂໍຈອງ:' : 'Requested:'} {formatDateTime(res.createdAtMs, lang)}
            </div>
          </div>

          <span
            className={`px-2 py-0.5 rounded border text-[11px] font-bold shrink-0 ${
              res.status === 'pending'
                ? 'bg-amber-100 text-amber-800 border-amber-300'
                : res.status === 'confirmed'
                  ? 'bg-indigo-100 text-indigo-950 border-indigo-300'
                  : res.status === 'seated'
                    ? 'bg-emerald-100 text-[#14532D] border-emerald-300'
                    : res.status === 'cancelled'
                      ? 'bg-red-100 text-red-700 border-red-200'
                      : 'bg-[#FAF7F2] text-[#526056] border-[#E5DFD3]'
            }`}
          >
            {labelReservationStatus(lang, res.status)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#312E81] bg-white border border-[#E5DFD3] rounded-lg px-3 py-2 font-mono-num">
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-[#14532D]" />
            {formatDateDMY(res.date)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#14532D]" />
            {res.time}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-[#14532D]" />
            {res.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
          </span>
        </div>

        {hasPreOrder && res.preOrderItems && (
          <div className="bg-white border border-emerald-200 rounded-lg p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between font-bold text-[#14532D]">
              <span>
                {lang === 'lo'
                  ? `ເມນູສັ່ງຈອງລ່ວງໜ້າ (${res.preOrderItems.length})`
                  : `Pre-ordered Items (${res.preOrderItems.length})`}
              </span>
              <span className="font-mono-num">
                {formatMoney(res.preOrderTotal || 0, res.preOrderCurrency || settings.baseCurrency)}
              </span>
            </div>
            {res.preOrderItems.map((it) => (
              <div key={it.lineId} className="flex justify-between gap-2 text-[11px]">
                <span>
                  <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                  {it.modifiers.length > 0 && (
                    <span className="text-[#526056]"> ({it.modifiers.map((m) => m.optionName).join(', ')})</span>
                  )}
                </span>
                <span className="font-mono-num text-[#526056]">
                  {formatMoney(
                    it.qty * (it.unitPrice + it.modifierDelta),
                    res.preOrderCurrency || settings.baseCurrency,
                  )}
                </span>
              </div>
            ))}
            {isActiveRes && (
              <div className="pt-1.5 border-t border-emerald-100 flex items-center justify-between text-[11px]">
                {hasKdsTicket ? (
                  <span className="font-bold text-[#15803D]">
                    {lang === 'lo' ? '✓ ສົ່ງເຂົ້າຄົວ / ບາແລ້ວ' : '✓ Sent to KDS'}
                  </span>
                ) : (
                  canManageTables && (
                    <button
                      type="button"
                      onClick={() => void fireReservationPreOrderToKitchen(res)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#14532D] text-white font-bold cursor-pointer hover:bg-[#166534]"
                    >
                      <Send className="w-3 h-3" />
                      <span>{lang === 'lo' ? 'ສົ່ງເຂົ້າຄົວດຽວນີ້' : 'Send to KDS'}</span>
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {res.note && <div className="text-xs text-[#526056]">* {res.note}</div>}

        {canManageTables && isActiveRes && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E5DFD3]">
            {res.status === 'pending' && (
              <button
                type="button"
                onClick={() => void updateTableReservationStatus(res, 'confirmed')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ຢືນຢັນຈອງ & ລັອກໂຕະ' : 'Confirm Reservation'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await prepareReservationOrder(res);
                openTableInPos(res.tableId);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-950 text-white text-xs font-bold hover:bg-indigo-900 cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ກຽມບິນລ່ວງໜ້າ / POS' : 'Prepare Bill / POS'}</span>
            </button>
            {res.status !== 'seated' && (
              <button
                type="button"
                disabled={isBeforeScheduledTime}
                title={
                  isBeforeScheduledTime
                    ? lang === 'lo'
                      ? `ລໍຖ້າເວລາຈອງ ${formatDateDMY(res.date)} ${res.time}`
                      : `Locked until ${formatDateDMY(res.date)} ${res.time}`
                    : undefined
                }
                onClick={async () => {
                  if (isBeforeScheduledTime) return;
                  await updateTableReservationStatus(res, 'seated');
                  openTableInPos(res.tableId);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-xs font-bold hover:bg-emerald-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {isBeforeScheduledTime && <Lock className="w-3 h-3" />}
                <span>{lang === 'lo' ? 'ເຂົ້ານັ່ງ · ເປີດ POS' : 'Seat & POS'}</span>
              </button>
            )}
            {(res.status === 'confirmed' || res.status === 'seated') && (
              <button
                type="button"
                disabled={isBeforeScheduledTime}
                onClick={() => void updateTableReservationStatus(res, 'completed')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{lang === 'lo' ? 'ສຳເລັດ' : 'Complete'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void updateTableReservationStatus(res, 'cancelled')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer ml-auto"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-[#E5DFD3] rounded-xl p-1">
          {(['active', 'completed', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                filter === f ? 'bg-[#14532D] text-white' : 'text-[#526056]'
              }`}
            >
              <span>
                {f === 'active'
                  ? lang === 'lo'
                    ? 'ກຳລັງດຳເນີນການ'
                    : 'Active'
                  : f === 'completed'
                    ? lang === 'lo'
                      ? 'ສຳເລັດ / ຍົກເລີກ'
                      : 'Completed'
                    : lang === 'lo'
                      ? 'ທັງໝົດ'
                      : 'All'}
              </span>
              <span
                className={`px-1.5 py-0.2 rounded font-mono-num text-[10px] font-bold ${
                  filter === f ? 'bg-white text-[#14532D]' : 'bg-[#FAF7F2] text-[#526056]'
                }`}
              >
                {filterCounts[f]}
              </span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setAppSurface('online_store')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#14532D] text-[#14532D] text-xs font-semibold hover:bg-emerald-50 cursor-pointer"
        >
          <Globe className="w-4 h-4" />
          {lang === 'lo' ? 'ເປີດໜ້າເວັບສັ່ງອາຫານລູກຄ້າ' : 'Open Customer Ordering Storefront'}
        </button>
      </div>

      {/* Section 1: Online Food & Drink Orders (Pickup / Delivery) */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-[#1A241E] flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-[#14532D]" />
          <span>
            {lang === 'lo'
              ? 'ອໍເດີສັ່ງອາຫານອອນລາຍ (ກັບບ້ານ / ຈັດສົ່ງ)'
              : 'Online Food & Drink Orders (Pickup / Delivery)'}
          </span>
          <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-xs font-mono-num">
            {visibleOrders.length}
          </span>
        </h3>

        {visibleOrders.length === 0 ? (
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-8 text-center text-xs text-[#526056]">
            {lang === 'lo' ? 'ບໍ່ມີອໍເດີສັ່ງອາຫານອອນລາຍໃນໝວດນີ້.' : 'No online food orders in this filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleOrders.map((ord) => {
              const branch = branches.find((b) => b.id === ord.branchId);
              const nextSt = nextStatusOf(ord.status, ord.orderType);
              const isDelivery = ord.orderType === 'delivery';
              const linkedPos = ord.linkedOrderId ? orders.find((o) => o.id === ord.linkedOrderId) : undefined;
              const isPaidOrVerified = ord.paymentStatus === 'verified' || linkedPos?.paymentStatus === 'paid';
              return (
                <div
                  key={ord.id}
                  className={`border rounded-xl p-5 space-y-4 border-l-4 ${
                    isDelivery
                      ? 'border-amber-200 border-l-amber-500 bg-amber-50/35'
                      : 'border-sky-200 border-l-sky-600 bg-sky-50/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 border-b border-[#E5DFD3] pb-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono-num font-bold text-base text-[#1A241E]">{ord.orderNumber}</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                            isDelivery
                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                              : 'bg-sky-100 text-sky-900 border-sky-300'
                          }`}
                        >
                          {isDelivery ? <Truck className="w-3 h-3" /> : <ShoppingBag className="w-3 h-3" />}
                          <span>{labelOrderType(lang, ord.orderType)}</span>
                        </span>
                        {branch && (
                          <span className="px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] font-semibold text-[#526056]">
                            {lang === 'lo' ? branch.nameLo : branch.name}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#526056] mt-0.5 font-mono-num">
                        {formatDateTime(ord.createdAtMs, lang)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num font-bold text-base text-[#1A241E]">
                        {formatMoney(ord.netTotal, ord.currency)}
                      </div>
                      <div
                        className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                          isPaidOrVerified ? 'text-[#15803D]' : 'text-amber-700'
                        }`}
                      >
                        {!isPaidOrVerified && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                        {labelPaymentMethod(lang, ord.paymentMethod)} ·{' '}
                        {labelPaymentStatus(lang, isPaidOrVerified ? 'verified' : ord.paymentStatus)}
                      </div>
                    </div>
                  </div>

                  {/* Customer Info */}
                  <div className="text-xs text-[#526056] space-y-1">
                    <div className="font-semibold text-[#1A241E] flex items-center gap-2">
                      <span>{ord.customerName}</span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-[#526056]">
                        <Phone className="w-3 h-3" /> {ord.customerPhone}
                      </span>
                    </div>
                    {(ord.deliveryAddress || ord.deliveryVillage || ord.deliveryDistrict) && (
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#14532D]" />
                        <span>
                          {ord.deliveryAddress ||
                            [
                              ord.deliveryVillage ? `${lang === 'lo' ? 'ບ້ານ' : 'Village'} ${ord.deliveryVillage}` : '',
                              ord.deliveryDistrict ? `${lang === 'lo' ? 'ເມືອງ' : 'District'} ${ord.deliveryDistrict}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                        </span>
                      </div>
                    )}
                    {(ord.paymentReference || ord.paymentMethod !== 'cash') && (
                      <div className="font-mono-num text-[#1A241E] bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {ord.paymentReference
                            ? `${lang === 'lo' ? 'ອ້າງອີງ:' : 'Ref:'} ${ord.paymentReference}`
                            : labelPaymentMethod(lang, ord.paymentMethod)}
                        </span>
                        <span className="text-[11px] text-[#526056]">
                          {lang === 'lo' ? 'ວັນທີ/ເວລາຈ່າຍ:' : 'Paid at:'} {formatDateTime(ord.createdAtMs, lang)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Items */}
                  <div className="bg-[#FAF7F2] rounded-lg p-3 space-y-1.5 text-xs">
                    {ord.items.map((it) => (
                      <div key={it.lineId} className="flex justify-between">
                        <span>
                          <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                          {it.modifiers.length > 0 && (
                            <span className="text-[#526056]"> ({it.modifiers.map((m) => m.optionName).join(', ')})</span>
                          )}
                        </span>
                        <span className="font-mono-num">
                          {formatMoney(it.qty * (it.unitPrice + it.modifierDelta), ord.currency)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Status Bar */}
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-[#526056]">
                    {FLOW.map((step) => (
                      <span
                        key={step}
                        className={
                          ord.status === step
                            ? 'font-bold text-[#14532D] underline'
                            : FLOW.indexOf(ord.status) > FLOW.indexOf(step)
                              ? 'text-[#15803D]'
                              : ''
                        }
                      >
                        {labelOnlineOrderStatus(lang, step)}
                      </span>
                    ))}
                  </div>

                  {/* Actions & Print Receipt */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5DFD3]">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => printOnlineReceipt(ord)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] text-xs font-semibold hover:border-[#14532D] cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ພິມບິນຄືນ' : 'Print Receipt'}</span>
                      </button>

                      {canManage && ord.status !== 'completed' && ord.status !== 'cancelled' && (
                        !isPaidOrVerified ? (
                          <button
                            type="button"
                            onClick={() => void updateOnlineOrderStatus(ord, ord.status, true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-xs font-semibold hover:bg-emerald-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {lang === 'lo' ? 'ຢືນຢັນຮັບເງິນແລ້ວ' : 'Verify Manual Payment'}
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-[#15803D]">
                            {lang === 'lo' ? '✓ ຮັບຊຳລະເງິນແລ້ວ' : '✓ Payment Verified'}
                          </span>
                        )
                      )}
                    </div>

                    {canManage && ord.status !== 'completed' && ord.status !== 'cancelled' && (
                      <div className="flex gap-2">
                        {ord.status === 'received' && (
                          <button
                            type="button"
                            onClick={() => void updateOnlineOrderStatus(ord, 'cancelled')}
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                          >
                            {lang === 'lo' ? 'ປະຕິເສດ' : 'Cancel'}
                          </button>
                        )}
                        {nextSt && nextSt !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceStatus(ord, nextSt)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            {ord.status === 'received'
                              ? lang === 'lo'
                                ? 'ຢືນຢັນ & ສົ່ງເຂົ້າຄົວ'
                                : 'Confirm & Send to KDS'
                              : `→ ${labelOnlineOrderStatus(lang, nextSt)}`}
                          </button>
                        )}
                        {(ord.status === 'ready' || ord.status === 'delivering') && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isPaidOrVerified) {
                                handleAdvanceStatus(ord, 'completed');
                              } else {
                                void updateOnlineOrderStatus(ord, 'completed', true);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {lang === 'lo' ? 'ຈັດສົ່ງລູກຄ້າແລ້ວ' : 'Delivered / Completed'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Online Table Reservations & Pre-Ordered Meals */}
      <div className="space-y-3 pt-2 border-t border-[#E5DFD3]">
        <h3 className="text-sm font-bold text-[#1A241E] flex items-center gap-2">
          <Calendar className="w-4 h-4 text-indigo-900" />
          <span>
            {lang === 'lo'
              ? 'ການຈອງໂຕະອອນລາຍ & ອາຫານຈອງລ່ວງໜ້າ'
              : 'Online Table Reservations & Pre-orders'}
          </span>
          <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-xs font-mono-num">
            {visibleReservations.length}
          </span>
        </h3>

        {visibleReservations.length === 0 ? (
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-8 text-center text-xs text-[#526056]">
            {lang === 'lo' ? 'ບໍ່ມີລາຍການຈອງໂຕະອອນລາຍໃນໝວດນີ້.' : 'No online table reservations in this filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleReservations.map((res) => renderReservationCard(res))}
          </div>
        )}
      </div>

      {paymentGuard && (
        <DeliveryPaymentGuardModal
          lang={lang}
          order={paymentGuard.order}
          targetStatus={paymentGuard.targetStatus}
          onConfirmPaidAndProceed={() => {
            void updateOnlineOrderStatus(paymentGuard.order, paymentGuard.targetStatus, true);
            setPaymentGuard(null);
          }}
          onProceedUnpaidCod={
            paymentGuard.targetStatus === 'delivering' && paymentGuard.order.paymentMethod === 'cash'
              ? () => {
                  void updateOnlineOrderStatus(paymentGuard.order, paymentGuard.targetStatus, false);
                  setPaymentGuard(null);
                }
              : undefined
          }
          onCancel={() => setPaymentGuard(null)}
        />
      )}
    </div>
  );
}
