import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Coffee,
  CreditCard,
  Eye,
  EyeOff,
  Gift,
  GitMerge,
  Globe,
  HandCoins,
  History,
  Lock,
  MapPin,
  Minus,
  Pencil,
  Phone,
  Plus,
  Printer,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Split,
  Trash2,
  Truck,
  User,
  Users,
  Utensils,
  XCircle,
} from 'lucide-react';
import {
  labelOnlineOrderStatus,
  labelOrderStatus,
  labelOrderType,
  labelPaymentMethod,
  labelPaymentStatus,
  labelReservationStatus,
  labelStation,
  labelTableName,
  labelTableStatus,
  labelTableZone,
} from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type {
  CurrencyCode,
  ModifierGroup,
  ModifierOption,
  OnlineOrder,
  OnlineOrderStatus,
  Order,
  OrderItemModifier,
  OrderLineItem,
  Product,
} from '../types/cafe';
import {
  computeOrderFinancials,
  convertCurrency,
  formatDateDMY,
  formatDateTime,
  formatElapsedDuration,
  formatMoney,
  formatShortReservationBadge,
  formatTimeHM,
  getTicketExpectedPrepMinutes,
  getTicketTimingInfo,
  makeId,
  parseReservationDateTimeMs,
  sortProductsByCategoryAndOrder,
  sortTablesByZoneAndNumber,
  toLocalYMD,
} from '../utils/cafeMath';
import { DeliveryPaymentGuardModal } from './DeliveryPaymentGuardModal';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

type PosMode = 'dine_in' | 'takeaway' | 'delivery' | 'online' | 'all' | 'history';

function WheelScrollStrip({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta !== 0) {
        e.preventDefault();
        el.scrollLeft += delta;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  return (
    <div ref={ref} className={`no-scrollbar overflow-x-auto ${className}`}>
      {children}
    </div>
  );
}

export function PosView() {
  const {
    lang,
    selectedBranchId,
    effectiveBranchId,
    branches,
    categories,
    products,
    modifierGroups,
    recipes,
    tables,
    tableReservations,
    orders,
    onlineOrders,
    kitchenTickets,
    accounts,
    settings,
    firebaseUser,
    can,
    createOrUpdatePosOrder,
    updateTableGuests,
    markTableClean,
    sendOrderItemsToKitchen,
    recordOrderPayment,
    voidOrderItem,
    moveOrderToTable,
    splitOrderItems,
    mergeOrders,
    assignOrderSponsor,
    reopenOrderFromHistory,
    prepareReservationOrder,
    updateTableReservationStatus,
    fireReservationPreOrderToKitchen,
    updateOnlineOrderStatus,
    setAppSurface,
    setPrintModal,
    posRequestedTableId,
    setPosRequestedTableId,
    confirm,
    showToast,
  } = useCafe();

  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyDate, setHistoryDate] = useState('');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [posMode, setPosMode] = useState<PosMode>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [isBillVisible, setIsBillVisible] = useState<boolean>(false);
  const [orderCurrency, setOrderCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [discountInput, setDiscountInput] = useState<string>('0');

  // Modifier Modal State
  const [pickingProduct, setPickingProduct] = useState<Product | null>(null);
  const [selectedModifiers, setSelectedModifiers] = useState<Record<string, ModifierOption[]>>({});
  const [itemNote, setItemNote] = useState('');

  // Quick Serving Option Modal on Existing Cart Line
  const [servingEditLine, setServingEditLine] = useState<OrderLineItem | null>(null);

  // Delivery Payment Guard Modal for Online Orders inside POS
  const [onlinePaymentGuard, setOnlinePaymentGuard] = useState<{
    order: OnlineOrder;
    targetStatus: OnlineOrderStatus;
  } | null>(null);

  // Gift Item to Tables Modal
  const [giftingLine, setGiftingLine] = useState<OrderLineItem | null>(null);
  const [giftTableIds, setGiftTableIds] = useState<string[]>([]);

  // Sponsor / Pay for Another Table Modal
  const [showSponsorModal, setShowSponsorModal] = useState(false);

  // Payment Modal State
  const [showPayModal, setShowPayModal] = useState(false);
  const [payMethod, setPayMethod] = useState<'cash' | 'bank_transfer' | 'qr'>('cash');
  const [payCurrency, setPayCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [payAmount, setPayAmount] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [payAccountId, setPayAccountId] = useState<string>('');
  const [payReference, setPayReference] = useState<string>('');
  const [includeSponsoredIds, setIncludeSponsoredIds] = useState<string[]>([]);
  const [paySubmitting, setPaySubmitting] = useState(false);

  // Move / Split / Merge Modals
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitLineIds, setSplitLineIds] = useState<string[]>([]);
  const [splitPayerTableId, setSplitPayerTableId] = useState<string>('');
  const [showMergeModal, setShowMergeModal] = useState(false);

  // Representative Guest Contact, Actual Guest Count & KDS Checkout Guard
  const [draftCustomerName, setDraftCustomerName] = useState('');
  const [draftCustomerPhone, setDraftCustomerPhone] = useState('');
  const [draftGuestCount, setDraftGuestCount] = useState<number>(1);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [kdsBlockedAlert, setKdsBlockedAlert] = useState<{ title: string; details: string[] } | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveOrderType: 'dine_in' | 'takeaway' | 'delivery' =
    posMode === 'takeaway' ? 'takeaway' : posMode === 'delivery' ? 'delivery' : 'dine_in';

  const branchTables = useMemo(
    () => sortTablesByZoneAndNumber(tables.filter((t) => t.branchId === effectiveBranchId)),
    [effectiveBranchId, tables],
  );
  const branchOrders = useMemo(
    () =>
      orders
        .filter((o) => o.branchId === effectiveBranchId && o.status !== 'completed' && o.status !== 'cancelled')
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [effectiveBranchId, orders],
  );
  const branchAccounts = useMemo(
    () => accounts.filter((a) => a.branchId === effectiveBranchId),
    [accounts, effectiveBranchId],
  );
  const selectablePayAccounts = useMemo(
    () => (branchAccounts.length > 0 ? branchAccounts : accounts),
    [accounts, branchAccounts],
  );

  const activeOrder: Order | null = useMemo(() => {
    if (!activeOrderId) return null;
    return orders.find((o) => o.id === activeOrderId) || null;
  }, [activeOrderId, orders]);

  const findOpenOrdersForTable = (tblId: string): Order[] => {
    if (!tblId) return [];
    const tbl = branchTables.find((x) => x.id === tblId);
    const list = branchOrders.filter((o) => o.tableId === tblId || (tbl?.currentOrderId && o.id === tbl.currentOrderId));
    return Array.from(new Map(list.map((o) => [o.id, o])).values());
  };

  const findOpenOrderForTable = (tblId: string): Order | undefined => {
    return findOpenOrdersForTable(tblId)[0];
  };

  const selectedTableActiveOrder =
    posMode === 'dine_in' && selectedTableId ? findOpenOrderForTable(selectedTableId) : undefined;

  const selectedTableOrders = useMemo(
    () => (posMode === 'dine_in' && selectedTableId ? findOpenOrdersForTable(selectedTableId) : []),
    [branchOrders, branchTables, posMode, selectedTableId],
  );

  // Bills displayed in the bill strip depending on posMode
  const visibleBillsStrip = useMemo(() => {
    if (posMode === 'all') return branchOrders;
    if (posMode === 'takeaway') return branchOrders.filter((o) => o.orderType === 'takeaway' && o.source !== 'online');
    if (posMode === 'delivery') return branchOrders.filter((o) => o.orderType === 'delivery' && o.source !== 'online');
    if (posMode === 'online') {
      return orders
        .filter(
          (o) =>
            (selectedBranchId === 'all' || o.branchId === selectedBranchId) &&
            o.source === 'online' &&
            o.status !== 'completed' &&
            o.status !== 'cancelled',
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    }
    // In dine_in: ONLY show bills of the selected table after a table is clicked!
    return selectedTableOrders;
  }, [branchOrders, orders, posMode, selectedBranchId, selectedTableOrders]);

  const branchActiveOnlineOrders = useMemo(
    () =>
      onlineOrders
        .filter(
          (o) =>
            (selectedBranchId === 'all' || o.branchId === selectedBranchId) &&
            o.status !== 'completed' &&
            o.status !== 'cancelled',
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [onlineOrders, selectedBranchId],
  );

  const branchOnlineTableReservations = useMemo(
    () =>
      tableReservations
        .filter(
          (r) =>
            (selectedBranchId === 'all' || r.branchId === selectedBranchId) &&
            (r.status === 'pending' || r.status === 'confirmed' || r.status === 'seated'),
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [selectedBranchId, tableReservations],
  );

  const branchCompletedOrders = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return orders
      .filter((o) => o.branchId === effectiveBranchId && (o.status === 'completed' || o.status === 'cancelled'))
      .filter((o) => {
        if (historyDate && toLocalYMD(o.createdAtMs) !== historyDate) return false;
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          (o.tableName || '').toLowerCase().includes(q) ||
          (o.customerName || '').toLowerCase().includes(q) ||
          (o.customerPhone || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [effectiveBranchId, historyDate, historySearch, orders]);

  const orderedQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    const target = activeOrder || selectedTableActiveOrder;
    if (!target) return map;
    for (const it of target.items) {
      if (it.voided) continue;
      map.set(it.productId, (map.get(it.productId) || 0) + it.qty);
    }
    return map;
  }, [activeOrder, selectedTableActiveOrder]);

  // Orders sponsored/paid by current activeOrder (or its table)
  const sponsoredByActiveOrder = useMemo(() => {
    if (!activeOrder) return [];
    return branchOrders.filter(
      (o) =>
        o.id !== activeOrder.id &&
        o.dueAmount > 0 &&
        ((o.paidByOrderId && o.paidByOrderId === activeOrder.id) ||
          (activeOrder.tableId && o.paidByTableId === activeOrder.tableId)),
    );
  }, [activeOrder, branchOrders]);

  // Tables that received gifts from another open table order
  const incomingGiftsByTable = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const o of branchOrders) {
      const fromName = o.tableName ? labelTableName(lang, o.tableName) : o.orderNumber;
      for (const it of o.items) {
        if (it.voided || !it.giftedToTableIds?.length) continue;
        for (const tid of it.giftedToTableIds) {
          const prev = map.get(tid) || [];
          if (!prev.includes(fromName)) map.set(tid, [...prev, fromName]);
        }
      }
    }
    return map;
  }, [branchOrders, lang]);

  useEffect(() => {
    if (!posRequestedTableId) return;
    setPosMode('dine_in');
    setSelectedTableId(posRequestedTableId);
    const tbl = tables.find((t) => t.id === posRequestedTableId);
    const existingOrd =
      (tbl?.currentOrderId ? branchOrders.find((o) => o.id === tbl.currentOrderId) : undefined) ||
      branchOrders.find((o) => o.tableId === posRequestedTableId);
    if (existingOrd) {
      setActiveOrderId(existingOrd.id);
      setOrderCurrency(existingOrd.currency);
      setDiscountInput(String(existingOrd.discountAmount));
      setDraftCustomerName(existingOrd.customerName || tbl?.reservation?.guestName || '');
      setDraftCustomerPhone(existingOrd.customerPhone || tbl?.reservation?.guestPhone || '');
      setDraftGuestCount(existingOrd.guestCount || tbl?.actualGuests || tbl?.reservation?.guests || 1);
      setIsBillVisible(true);
    } else {
      setActiveOrderId(null);
      setDiscountInput('0');
      setDraftCustomerName(tbl?.reservation?.guestName || '');
      setDraftCustomerPhone(tbl?.reservation?.guestPhone || '');
      setDraftGuestCount(tbl?.actualGuests || tbl?.reservation?.guests || 1);
      setIsBillVisible(false);
    }
    setPosRequestedTableId(null);
  }, [branchOrders, posRequestedTableId, setPosRequestedTableId, tables]);

  const handleModeChange = (nextMode: PosMode) => {
    setPosMode(nextMode);
    if (nextMode !== 'dine_in') {
      setSelectedTableId('');
      setActiveOrderId(null);
      setDraftCustomerName('');
      setDraftCustomerPhone('');
      setDraftGuestCount(1);
      setIsBillVisible(false);
    } else {
      setActiveOrderId(null);
      setDraftCustomerName('');
      setDraftCustomerPhone('');
      setDraftGuestCount(1);
      setIsBillVisible(false);
    }
  };

  const handleSelectTable = (tid: string) => {
    setPosMode('dine_in');
    setSelectedTableId(tid);
    if (!tid) {
      setActiveOrderId(null);
      setDraftCustomerName('');
      setDraftCustomerPhone('');
      setDraftGuestCount(1);
      setIsBillVisible(false);
      return;
    }
    const tbl = branchTables.find((t) => t.id === tid);
    const existingOrd = findOpenOrderForTable(tid);
    if (existingOrd) {
      setActiveOrderId(existingOrd.id);
      setOrderCurrency(existingOrd.currency);
      setDiscountInput(String(existingOrd.discountAmount));
      setDraftCustomerName(existingOrd.customerName || tbl?.reservation?.guestName || '');
      setDraftCustomerPhone(existingOrd.customerPhone || tbl?.reservation?.guestPhone || '');
      setDraftGuestCount(existingOrd.guestCount || tbl?.actualGuests || tbl?.reservation?.guests || 1);
      setIsBillVisible(true);
    } else {
      setActiveOrderId(null);
      setDiscountInput('0');
      setDraftCustomerName(tbl?.reservation?.guestName || '');
      setDraftCustomerPhone(tbl?.reservation?.guestPhone || '');
      setDraftGuestCount(tbl?.actualGuests || tbl?.reservation?.guests || 1);
      setIsBillVisible(false);
    }
  };

  const handleOpenBill = (o: Order) => {
    setActiveOrderId(o.id);
    if (o.tableId) setSelectedTableId(o.tableId);
    const tbl = o.tableId ? branchTables.find((t) => t.id === o.tableId) : undefined;
    setOrderCurrency(o.currency);
    setDiscountInput(String(o.discountAmount));
    setDraftCustomerName(o.customerName || '');
    setDraftCustomerPhone(o.customerPhone || '');
    setDraftGuestCount(o.guestCount || tbl?.actualGuests || tbl?.reservation?.guests || 1);
    setIsBillVisible(true);
  };

  const filteredProducts = useMemo(() => {
    const matched = products.filter((p) => {
      if (!p.isActive) return false;
      const override = p.branchOverrides?.[effectiveBranchId];
      if (override && override.isActive === false) return false;
      if (selectedCat !== 'all' && p.categoryId !== selectedCat) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.nameLo.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
        );
      }
      return true;
    });
    return sortProductsByCategoryAndOrder(matched, categories);
  }, [categories, effectiveBranchId, products, searchTerm, selectedCat]);

  const getProductPrice = (p: Product) => {
    const override = p.branchOverrides?.[effectiveBranchId];
    return override?.price !== undefined ? override.price : p.price;
  };

  const getProductCogs = (p: Product) => {
    const rec = recipes.find((r) => r.productId === p.id);
    return rec ? rec.totalCost : p.cost || 0;
  };

  // Resolve modifier groups strictly from the product's explicit modifierGroupIds
  const getPickerGroupIdsForProduct = (p: Product): string[] => {
    return [...(p.modifierGroupIds || [])];
  };

  const startNewOrder = async (tblId?: string) => {
    const targetTblId = tblId || selectedTableId;
    if (effectiveOrderType === 'dine_in' && targetTblId) {
      const existingOrd = findOpenOrderForTable(targetTblId);
      if (existingOrd) {
        setActiveOrderId(existingOrd.id);
        setOrderCurrency(existingOrd.currency);
        setDiscountInput(String(existingOrd.discountAmount));
        setIsBillVisible(true);
        showToast(
          lang === 'lo'
            ? `ໂຕະນີ້ມີບິນ ${existingOrd.orderNumber} ຢູ່ແລ້ວ — ໃຫ້ສັ່ງເພີ່ມໃນບິນດຽວກັນ`
            : `Table already has ${existingOrd.orderNumber} — add items to the same bill`,
          'info',
        );
        return;
      }
    }

    const tbl = effectiveOrderType === 'dine_in' ? branchTables.find((t) => t.id === targetTblId) : undefined;
    const resolvedGuests = tbl ? Math.max(1, draftGuestCount || tbl.actualGuests || tbl.reservation?.guests || 1) : undefined;
    const fin = computeOrderFinancials({
      items: [],
      discountAmount: 0,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: 0,
      currency: orderCurrency,
      baseCurrency: settings.baseCurrency,
      rates: settings.exchangeRates,
    });
    const newOrder: Order = {
      id: makeId('ord'),
      orderNumber: `POS-${Date.now().toString().slice(-6)}`,
      branchId: effectiveBranchId,
      source: 'pos',
      orderType: tbl ? 'dine_in' : effectiveOrderType,
      tableId: tbl?.id || '',
      tableName: tbl?.name || '',
      ...(resolvedGuests ? { guestCount: resolvedGuests } : {}),
      customerName: draftCustomerName.trim() || tbl?.reservation?.guestName || '',
      customerPhone: draftCustomerPhone.trim() || tbl?.reservation?.guestPhone || '',
      items: [],
      currency: orderCurrency,
      exchangeRatesSnapshot: { ...settings.exchangeRates },
      ...fin,
      status: 'open',
      paymentStatus: 'unpaid',
      createdByUid: firebaseUser?.uid || 'staff',
      createdAtMs: Date.now(),
    };
    await createOrUpdatePosOrder(newOrder, tbl?.status === 'reserved' ? { keepTableStatus: true } : undefined);
    setActiveOrderId(newOrder.id);
    setDiscountInput('0');
    setIsBillVisible(true);
  };

  const openProductPicker = (p: Product) => {
    const grpIds = getPickerGroupIdsForProduct(p);
    if (grpIds.length === 0) {
      void addLineItemToOrder(p, [], '');
      return;
    }
    const defaults: Record<string, ModifierOption[]> = {};
    for (const gid of grpIds) {
      const grp = modifierGroups.find((g) => g.id === gid);
      if (grp && grp.required && grp.options.length > 0) {
        defaults[gid] = [grp.options[0]];
      }
    }
    setSelectedModifiers(defaults);
    setItemNote('');
    setPickingProduct(p);
  };

  const addLineItemToOrder = async (p: Product, mods: OrderItemModifier[], note: string) => {
    let targetOrder = activeOrder;
    if (!targetOrder && effectiveOrderType === 'dine_in' && selectedTableId) {
      const existingForTable = findOpenOrderForTable(selectedTableId);
      if (existingForTable) {
        targetOrder = existingForTable;
        setActiveOrderId(existingForTable.id);
      }
    }
    if (!targetOrder) {
      const tbl = effectiveOrderType === 'dine_in' ? branchTables.find((t) => t.id === selectedTableId) : undefined;
      const resolvedGuests = tbl ? Math.max(1, draftGuestCount || tbl.actualGuests || tbl.reservation?.guests || 1) : undefined;
      targetOrder = {
        id: makeId('ord'),
        orderNumber: `POS-${Date.now().toString().slice(-6)}`,
        branchId: effectiveBranchId,
        source: 'pos',
        orderType: tbl ? 'dine_in' : effectiveOrderType,
        tableId: tbl?.id || '',
        tableName: tbl?.name || '',
        ...(resolvedGuests ? { guestCount: resolvedGuests } : {}),
        customerName: draftCustomerName.trim() || tbl?.reservation?.guestName || '',
        customerPhone: draftCustomerPhone.trim() || tbl?.reservation?.guestPhone || '',
        items: [],
        currency: orderCurrency,
        exchangeRatesSnapshot: { ...settings.exchangeRates },
        subtotal: 0,
        discountAmount: 0,
        serviceChargeAmount: 0,
        taxAmount: 0,
        netTotal: 0,
        paidAmount: 0,
        dueAmount: 0,
        cogsCost: 0,
        status: 'open',
        paymentStatus: 'unpaid',
        createdByUid: firebaseUser?.uid || 'staff',
        createdAtMs: Date.now(),
      };
      setActiveOrderId(targetOrder.id);
    }

    const isAddOnOrder = Boolean(
      targetOrder.status === 'sent' || targetOrder.items.some((i) => i.sentToKitchen && !i.voided),
    );
    const modDelta = mods.reduce((s, m) => s + m.priceDelta, 0);
    const newLine: OrderLineItem = {
      lineId: makeId('ln'),
      productId: p.id,
      name: p.name,
      nameLo: p.nameLo,
      station: p.station,
      qty: 1,
      unitPrice: getProductPrice(p),
      modifierDelta: modDelta,
      modifiers: mods,
      note: note.trim(),
      sentToKitchen: false,
      isAddOn: isAddOnOrder,
      cogsPerUnit: getProductCogs(p),
    };

    const nextItems = [...targetOrder.items, newLine];
    const fin = computeOrderFinancials({
      items: nextItems,
      discountAmount: Number(discountInput || targetOrder.discountAmount || 0),
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: targetOrder.paidAmount,
      currency: targetOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: targetOrder.exchangeRatesSnapshot,
    });

    const targetTable = targetOrder.tableId ? branchTables.find((t) => t.id === targetOrder.tableId) : undefined;
    await createOrUpdatePosOrder(
      { ...targetOrder, items: nextItems, ...fin },
      targetTable?.status === 'reserved' ? { keepTableStatus: true } : undefined,
    );
    setPickingProduct(null);
    setIsBillVisible(true);
  };

  const updateLineQty = async (lineId: string, delta: number) => {
    if (!activeOrder) return;
    const target = activeOrder.items.find((i) => i.lineId === lineId);
    if (!target) return;
    if (target.sentToKitchen && delta < 0) {
      showToast(
        lang === 'lo' ? 'ລາຍການທີ່ສົ່ງຄົວແລ້ວຕ້ອງໃຊ້ປຸ່ມຍົກເລີກ' : 'Sent items must be voided with reason',
        'error',
      );
      return;
    }

    const nextItems =
      target.sentToKitchen && delta > 0
        ? [
            ...activeOrder.items,
            {
              ...target,
              lineId: makeId('ln'),
              qty: delta,
              sentToKitchen: false,
              isAddOn: true,
            },
          ]
        : activeOrder.items
            .map((it) => (it.lineId === lineId ? { ...it, qty: it.qty + delta } : it))
            .filter((it) => it.qty > 0);

    const fin = computeOrderFinancials({
      items: nextItems,
      discountAmount: activeOrder.discountAmount,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: activeOrder.paidAmount,
      currency: activeOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    await createOrUpdatePosOrder({ ...activeOrder, items: nextItems, ...fin });
  };

  const getServingGroupsForLine = (line: OrderLineItem): ModifierGroup[] => {
    const product = products.find((p) => p.id === line.productId);
    const groupIds = product ? getPickerGroupIdsForProduct(product) : [];
    const seen = new Set<string>();
    const list: ModifierGroup[] = [];
    for (const gid of groupIds) {
      if (seen.has(gid)) continue;
      seen.add(gid);
      const grp = modifierGroups.find((g) => g.id === gid);
      if (grp && grp.options.length > 0) list.push(grp);
    }
    return list;
  };

  const toggleQuickServingOption = async (
    line: OrderLineItem,
    grp: ModifierGroup,
    opt: ModifierOption,
  ) => {
    if (!activeOrder) return;
    const isSameGroup = (m: OrderItemModifier) =>
      m.groupName === grp.nameLo || m.groupName === grp.name;
    const isSameOption = (m: OrderItemModifier) =>
      m.optionName === opt.nameLo || m.optionName === opt.name;

    const alreadySelected = line.modifiers.some((m) => isSameGroup(m) && isSameOption(m)) ||
      line.modifiers.some((m) => isSameOption(m));

    const newModEntry: OrderItemModifier = {
      groupName: lang === 'lo' ? grp.nameLo : grp.name,
      optionName: lang === 'lo' ? opt.nameLo : opt.name,
      priceDelta: opt.priceDelta || 0,
    };

    let nextMods: OrderItemModifier[];
    if (grp.multiSelect) {
      if (alreadySelected) {
        nextMods = line.modifiers.filter((m) => !(isSameOption(m) && (isSameGroup(m) || !m.groupName)));
      } else {
        nextMods = [...line.modifiers, newModEntry];
      }
    } else {
      const others = line.modifiers.filter((m) => !isSameGroup(m) && !isSameOption(m));
      if (alreadySelected) {
        if (grp.required) {
          return;
        }
        nextMods = others;
      } else {
        nextMods = [...others, newModEntry];
      }
    }

    const modDelta = nextMods.reduce((s, m) => s + (m.priceDelta || 0), 0);
    const nextItems = activeOrder.items.map((it) =>
      it.lineId === line.lineId ? { ...it, modifiers: nextMods, modifierDelta: modDelta } : it,
    );
    const fin = computeOrderFinancials({
      items: nextItems,
      discountAmount: activeOrder.discountAmount,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: activeOrder.paidAmount,
      currency: activeOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    await createOrUpdatePosOrder({ ...activeOrder, items: nextItems, ...fin });
    const updatedLine = nextItems.find((it) => it.lineId === line.lineId) || null;
    setServingEditLine(updatedLine);
  };

  const saveGiftTablesForLine = async () => {
    if (!activeOrder || !giftingLine) return;
    const names = branchTables
      .filter((t) => giftTableIds.includes(t.id))
      .map((t) => labelTableName(lang, t.name));
    const nextItems = activeOrder.items.map((it) =>
      it.lineId === giftingLine.lineId
        ? { ...it, giftedToTableIds: giftTableIds, giftedToTableNames: names }
        : it,
    );
    await createOrUpdatePosOrder({ ...activeOrder, items: nextItems });
    showToast(
      names.length > 0
        ? lang === 'lo'
          ? `ມອບໃຫ້: ${names.join(', ')} ແລ້ວ`
          : `Marked as gift to: ${names.join(', ')}`
        : lang === 'lo'
          ? 'ຍົກເລີກການມອບໃຫ້ໂຕະອື່ນແລ້ວ'
          : 'Cleared table gift mark',
      'success',
    );
    setGiftingLine(null);
  };

  const applyDiscount = async (valStr: string) => {
    setDiscountInput(valStr);
    if (!activeOrder) return;
    const disc = Number(valStr || 0);
    const fin = computeOrderFinancials({
      items: activeOrder.items,
      discountAmount: disc,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: activeOrder.paidAmount,
      currency: activeOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    await createOrUpdatePosOrder({ ...activeOrder, ...fin });
  };

  const switchCurrency = async (cur: CurrencyCode) => {
    setOrderCurrency(cur);
    if (!activeOrder) return;
    const convertedDiscount = convertCurrency(
      activeOrder.discountAmount,
      activeOrder.currency,
      cur,
      activeOrder.exchangeRatesSnapshot,
    );
    const convertedPaid = convertCurrency(
      activeOrder.paidAmount,
      activeOrder.currency,
      cur,
      activeOrder.exchangeRatesSnapshot,
    );
    const fin = computeOrderFinancials({
      items: activeOrder.items,
      discountAmount: convertedDiscount,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: convertedPaid,
      currency: cur,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    setDiscountInput(String(convertedDiscount));
    await createOrUpdatePosOrder({ ...activeOrder, currency: cur, ...fin });
  };

  const computeCombinedDueInCurrency = (cur: CurrencyCode, spIds: string[]): number => {
    if (!activeOrder) return 0;
    const ownDue = convertCurrency(activeOrder.dueAmount, activeOrder.currency, cur, activeOrder.exchangeRatesSnapshot);
    const spDue = sponsoredByActiveOrder
      .filter((s) => spIds.includes(s.id))
      .reduce(
        (sum, s) => sum + convertCurrency(s.dueAmount, s.currency, cur, s.exchangeRatesSnapshot),
        0,
      );
    return cur === 'LAK' ? Math.round(ownDue + spDue) : Math.round((ownDue + spDue) * 100) / 100;
  };

  const saveOrderCustomerContact = async (nextName: string, nextPhone: string) => {
    if (!activeOrder) return;
    const cleanName = nextName.trim().slice(0, 120);
    const cleanPhone = nextPhone.trim().slice(0, 40);
    if (cleanName === (activeOrder.customerName || '') && cleanPhone === (activeOrder.customerPhone || '')) return;
    await createOrUpdatePosOrder({
      ...activeOrder,
      customerName: cleanName,
      customerPhone: cleanPhone,
    });
  };

  const activeOrderTickets = useMemo(() => {
    if (!activeOrder) return [];
    return kitchenTickets.filter((t) => t.orderId === activeOrder.id);
  }, [activeOrder, kitchenTickets]);

  const unreadyActiveTickets = useMemo(
    () => activeOrderTickets.filter((t) => t.status !== 'ready'),
    [activeOrderTickets],
  );

  const branchUnsentOrders = useMemo(
    () => branchOrders.filter((o) => o.items.some((i) => !i.sentToKitchen && !i.voided)),
    [branchOrders],
  );

  const branchOverdueTickets = useMemo(
    () =>
      kitchenTickets
        .filter((t) => t.branchId === effectiveBranchId && t.status !== 'ready')
        .filter((t) => getTicketTimingInfo(t, products, nowMs).isOverdue),
    [effectiveBranchId, kitchenTickets, nowMs, products],
  );

  const oneHourReservationAlerts = useMemo(() => {
    const ticketAlerts = kitchenTickets
      .filter((t) => t.branchId === effectiveBranchId && t.status === 'pending')
      .map((t) => ({ ticket: t, timing: getTicketTimingInfo(t, products, nowMs) }))
      .filter((x) => x.timing.isWithinOneHourAlert);

    const linkedResIds = new Set(
      ticketAlerts.map((x) => x.ticket.reservationId).filter((id): id is string => Boolean(id)),
    );

    const pendingResAlerts = tableReservations
      .filter((r) => r.branchId === effectiveBranchId)
      .filter(
        (r) =>
          (r.status === 'pending' || r.status === 'confirmed') &&
          (r.preOrderItems?.length || 0) > 0 &&
          !linkedResIds.has(r.id),
      )
      .map((r) => {
        const scheduledMs = parseReservationDateTimeMs(r.date, r.time);
        const minsUntil = scheduledMs ? Math.ceil((scheduledMs - nowMs) / 60000) : null;
        const leadMinutes = Math.max(5, Math.min(1440, Number(r.alertMinutesBefore ?? 60)));
        return { res: r, minsUntil, leadMinutes };
      })
      .filter((x) => x.minsUntil !== null && x.minsUntil <= x.leadMinutes);

    return { ticketAlerts, pendingResAlerts, total: ticketAlerts.length + pendingResAlerts.length };
  }, [effectiveBranchId, kitchenTickets, nowMs, products, tableReservations]);

  const unsentCount = activeOrder ? activeOrder.items.filter((i) => !i.sentToKitchen && !i.voided).length : 0;

  const handleAdjustBillGuestCount = async (nextCount: number) => {
    const clean = Math.max(1, Math.min(100, Math.round(nextCount)));
    setDraftGuestCount(clean);
    const targetTableId = activeOrder?.tableId || (posMode === 'dine_in' ? selectedTableId : '');
    if (targetTableId) {
      await updateTableGuests(targetTableId, clean);
    }
  };

  const handleOnlineAdvanceStatus = (ord: OnlineOrder, targetStatus: OnlineOrderStatus) => {
    const linkedPos = ord.linkedOrderId ? orders.find((o) => o.id === ord.linkedOrderId) : undefined;
    const isPaidOrVerified = ord.paymentStatus === 'verified' || linkedPos?.paymentStatus === 'paid';
    if ((targetStatus === 'delivering' || targetStatus === 'completed') && !isPaidOrVerified) {
      setOnlinePaymentGuard({ order: ord, targetStatus });
      return;
    }
    void updateOnlineOrderStatus(ord, targetStatus);
  };

  const openPaymentDialog = () => {
    if (!activeOrder) return;

    const orderTable = activeOrder.tableId ? branchTables.find((t) => t.id === activeOrder.tableId) : undefined;
    const isResOrder = Boolean(activeOrder.reservationId || orderTable?.status === 'reserved');

    if (unsentCount > 0) {
      setKdsBlockedAlert({
        title:
          lang === 'lo'
            ? 'ຍັງບໍ່ໄດ້ກົດສົ່ງຄົວ / ບາກາເຟ!'
            : 'Unsent Items Must Be Sent to Kitchen/Bar First!',
        details: [
          lang === 'lo'
            ? `ບິນນີ້ຍັງມີ ${unsentCount} ລາຍການທີ່ຍັງບໍ່ໄດ້ກົດປຸ່ມ "ສົ່ງຄົວ/ບາ". ກະລຸນາກົດສົ່ງຄົວ/ບາ ແລະ ໃຫ້ຄົວຢືນຢັນວ່າ "ສຳເລັດ / ພ້ອມເສີບ" ກ່ອນຈຶ່ງຮັບເງິນໄດ້.`
            : `${unsentCount} item(s) have not been sent to Kitchen/Bar yet. Send to KDS and confirm Ready before checkout.`,
        ],
      });
      return;
    }

    if (isResOrder && activeOrderTickets.length === 0) {
      setKdsBlockedAlert({
        title:
          lang === 'lo'
            ? 'ບິນຈອງລ່ວງໜ້າຍັງບໍ່ໄດ້ຜ່ານຄົວ / ບາ!'
            : 'Advance Reservation Bill Must Clear KDS First!',
        details: [
          lang === 'lo'
            ? 'ກະລຸນາສົ່ງອໍເດີເຂົ້າຄົວ/ບາ ແລະ ໃຫ້ຄົວກົດຢືນຢັນ "ສຳເລັດ / ພ້ອມເສີບ" ໃນໜ້າຈໍ KDS ກ່ອນຈຶ່ງສາມາດຮັບຊຳລະເງິນໄດ້.'
            : 'Send items to Kitchen/Bar and confirm Ready on KDS before collecting payment.',
        ],
      });
      return;
    }

    if (unreadyActiveTickets.length > 0) {
      setKdsBlockedAlert({
        title:
          lang === 'lo'
            ? 'ຍັງບໍ່ທັນໄດ້ສົ່ງຈາກ ຄົວ/ບາ ໃຫ້ລູກຄ້າເທື່ອ!'
            : 'Kitchen / Bar Has Not Marked Order Ready Yet!',
        details: [
          lang === 'lo'
            ? 'ຕ້ອງໃຫ້ພະນັກງານຄົວ/ບາກົດຢືນຢັນວ່າ "ສຳເລັດ / ພ້ອມເສີບ" ໃນໜ້າຈໍ KDS ກ່ອນ ຈຶ່ງສາມາດຮັບເງິນໄດ້:'
            : 'Kitchen/Bar must confirm "Mark Ready" on KDS before checkout payment can be accepted:',
          ...unreadyActiveTickets.map((t) => {
            const timing = getTicketTimingInfo(t, products, nowMs);
            return `${labelStation(lang, t.station)} (${t.ticketNumber}) — ${
              timing.isWaitingFutureWindow
                ? lang === 'lo'
                  ? `ລໍຖ້າຮອບຈອງ ${formatDateDMY(t.reservationDate)} ${t.reservationTime || ''}`
                  : `Scheduled ${formatDateDMY(t.reservationDate)} ${t.reservationTime || ''}`
                : t.status === 'pending'
                  ? lang === 'lo'
                    ? 'ລໍຖ້າຄົວ/ບາຮັບອໍເດີ'
                    : 'Pending'
                  : lang === 'lo'
                    ? 'ກຳລັງປຸງແຕ່ງ'
                    : 'Preparing'
            } (${timing.minsAgo}/${timing.expectedMins} ${lang === 'lo' ? 'ນາທີ' : 'm'})`;
          }),
        ],
      });
      return;
    }

    const defaultSpIds = sponsoredByActiveOrder.map((s) => s.id);
    setIncludeSponsoredIds(defaultSpIds);
    setPayCurrency(activeOrder.currency);
    const totalDue = computeCombinedDueInCurrency(activeOrder.currency, defaultSpIds);
    setPayAmount(String(totalDue));
    setCashTendered(String(totalDue));
    const defaultAcc =
      selectablePayAccounts.find((a) => a.type === 'cash_drawer')?.id || selectablePayAccounts[0]?.id || '';
    setPayAccountId(defaultAcc);
    setPayMethod('cash');
    setPayReference('');
    setShowPayModal(true);
  };

  const handleConfirmPayment = async () => {
    if (!activeOrder || paySubmitting) return;
    const chosenAccountId = payAccountId || selectablePayAccounts[0]?.id || '';
    if (!chosenAccountId) {
      showToast(
        lang === 'lo'
          ? 'ຍັງບໍ່ມີບັນຊີຮັບເງິນໃນລະບົບ ກະລຸນາສ້າງບັນຊີໃນໜ້າການເງິນກ່ອນ'
          : 'No deposit account found. Please configure a payment account first.',
        'error',
      );
      return;
    }
    const amt = Math.max(0, Number(payAmount || 0));
    if (amt <= 0 && combinedDueInPayCurrency > 0.01) {
      showToast(
        lang === 'lo' ? 'ກະລຸນາລະບຸຈຳນວນເງິນທີ່ຈະຮັບຊຳລະ' : 'Please enter a valid payment amount',
        'error',
      );
      return;
    }
    const checkedSponsored = sponsoredByActiveOrder.filter((s) => includeSponsoredIds.includes(s.id));

    for (const sp of checkedSponsored) {
      const spUnsent = sp.items.filter((i) => !i.sentToKitchen && !i.voided).length;
      const spUnready = kitchenTickets.filter((t) => t.orderId === sp.id && t.status !== 'ready');
      if (spUnsent > 0 || spUnready.length > 0) {
        setShowPayModal(false);
        setKdsBlockedAlert({
          title:
            lang === 'lo'
              ? `ໂຕະທີ່ຮັບຈ່າຍ (${sp.tableName ? labelTableName(lang, sp.tableName) : sp.orderNumber}) ຍັງບໍ່ພ້ອມເສີບ!`
              : `Sponsored bill (${sp.tableName || sp.orderNumber}) is not Ready in KDS yet!`,
          details: [
            lang === 'lo'
              ? 'ຕ້ອງໃຫ້ຄົວ/ບາກົດຢືນຢັນ "ສຳເລັດ / ພ້ອມເສີບ" ໃຫ້ຄົບທຸກລາຍການກ່ອນ ຈຶ່ງສາມາດຮັບເງິນໄດ້.'
              : 'All Kitchen/Bar tickets must be marked Ready before collecting payment.',
          ],
        });
        return;
      }
    }

    setPaySubmitting(true);
    try {
      const updated = await recordOrderPayment({
        order: activeOrder,
        accountId: chosenAccountId,
        method: payMethod,
        currency: payCurrency,
        amount: amt,
        cashTendered: payMethod === 'cash' ? Number(cashTendered || amt) : undefined,
        reference: payReference,
        autoVerify: true,
        sponsoredOrders: checkedSponsored,
      });

      setShowPayModal(false);
      if (updated.paymentStatus === 'paid') {
        setPrintModal({
          kind: 'receipt',
          title: `${lang === 'lo' ? 'ໃບບິນ' : 'Receipt'} · ${updated.orderNumber}`,
          order: updated,
        });
        setActiveOrderId(null);
        setDraftCustomerName('');
        setDraftCustomerPhone('');
        setIsBillVisible(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(
        lang === 'lo' ? `ບັນທຶກການຮັບເງິນບໍ່ສຳເລັດ: ${msg}` : `Payment failed: ${msg}`,
        'error',
      );
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleVoidLine = async (lineId: string) => {
    if (!activeOrder) return;
    const ok = await confirm({
      title: lang === 'lo' ? 'ຢືນຢັນການຍົກເລີກລາຍການ' : 'Confirm Void Item',
      message:
        lang === 'lo'
          ? 'ລາຍການນີ້ຈະຖືກໝາຍວ່າຍົກເລີກ ແລະ ບັນທຶກລົງໃນ Audit Log.'
          : 'This item will be marked voided and logged in the Audit Log.',
      confirmLabel: lang === 'lo' ? 'ຍົກເລີກລາຍການ' : 'Void Item',
      danger: true,
    });
    if (!ok) return;
    await voidOrderItem(activeOrder, lineId, 'Voided at POS by staff');
  };

  const combinedDueInPayCurrency = computeCombinedDueInCurrency(payCurrency, includeSponsoredIds);
  const changePreview =
    payMethod === 'cash' ? Math.max(0, Number(cashTendered || 0) - Number(payAmount || 0)) : 0;
  const activeItemCount = activeOrder ? activeOrder.items.filter((i) => !i.voided).reduce((s, i) => s + i.qty, 0) : 0;

  const formatOrderDisplayLabel = (o: Order) => {
    const place = o.tableName ? labelTableName(lang, o.tableName) : labelOrderType(lang, o.orderType);
    if (o.customerName?.trim()) {
      return `${place} · ${o.customerName.trim()}`;
    }
    const cnt = o.items.filter((i) => !i.voided).reduce((s, i) => s + i.qty, 0);
    return `${place} · ${cnt} ${lang === 'lo' ? 'ລາຍການ' : 'items'}`;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Menu & Tables Section (Expands to 12 cols when bill is hidden) */}
      <div className={`${isBillVisible ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4`}>
        {/* Mode Bar, Table Selector (dine_in only), and Open Bills */}
        <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-[#FAF7F2] p-1 rounded-lg border border-[#E5DFD3]">
              {(
                [
                  { id: 'dine_in', lo: 'ກິນໃນຮ້ານ', en: 'Dine-in' },
                  { id: 'takeaway', lo: 'ກັບບ້ານ', en: 'Takeaway' },
                  { id: 'delivery', lo: 'ຈັດສົ່ງ', en: 'Delivery' },
                  { id: 'online', lo: 'ອໍເດີອອນລາຍ', en: 'Online Orders' },
                  { id: 'all', lo: 'ເບິ່ງທັງໝົດ', en: 'View All' },
                  { id: 'history', lo: 'ປະຫວັດບິນ', en: 'History' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeChange(m.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                    posMode === m.id ? 'bg-[#14532D] text-white' : 'text-[#526056] hover:text-[#1A241E]'
                  }`}
                >
                  <span>{lang === 'lo' ? m.lo : m.en}</span>
                  {m.id === 'online' && branchActiveOnlineOrders.length + branchOnlineTableReservations.length > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded font-mono-num text-[10px] font-bold ${
                        posMode === 'online' ? 'bg-white text-[#14532D]' : 'bg-amber-200 text-amber-950'
                      }`}
                    >
                      {branchActiveOnlineOrders.length + branchOnlineTableReservations.length}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {posMode === 'dine_in' && (
                <select
                  value={selectedTableId}
                  onChange={(e) => handleSelectTable(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E]"
                >
                  <option value="">{lang === 'lo' ? '-- ເລືອກໂຕະ --' : '-- Select Table --'}</option>
                  {branchTables.map((t) => {
                    const ord = findOpenOrderForTable(t.id);
                    return (
                      <option key={t.id} value={t.id}>
                        {labelTableName(lang, t.name)} (
                        {ord
                          ? ord.paidByTableName
                            ? lang === 'lo'
                              ? 'ກິນຟຣີ·ມີຜູ້ຈ່າຍ'
                              : 'Sponsored'
                            : lang === 'lo'
                              ? 'ມີອໍເດີແລ້ວ'
                              : 'Ordered'
                          : labelTableStatus(lang, t.status)}
                        )
                      </option>
                    );
                  })}
                </select>
              )}

              {posMode !== 'all' && posMode !== 'online' && posMode !== 'history' && (
                <button
                  type="button"
                  disabled={posMode === 'dine_in' && Boolean(selectedTableActiveOrder)}
                  onClick={() => void startNewOrder()}
                  title={
                    selectedTableActiveOrder
                      ? lang === 'lo'
                        ? 'ໂຕະນີ້ມີບິນເປີດຢູ່ແລ້ວ — ໃຫ້ສັ່ງເພີ່ມໃນບິນເດີມ'
                        : 'Table already has an active bill — add items to the existing bill'
                      : undefined
                  }
                  className="h-9 px-3 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  {selectedTableActiveOrder
                    ? lang === 'lo'
                      ? 'ມີບິນແລ້ວ · ສັ່ງເພີ່ມ'
                      : 'Ordered · Add-on'
                    : `+ ${lang === 'lo' ? 'ອໍເດີໃໝ່' : 'New Order'}`}
                </button>
              )}

              {posMode === 'online' && (
                <button
                  type="button"
                  onClick={() => setAppSurface('online_store')}
                  className="h-9 px-3 rounded-lg border border-[#14532D] text-[#14532D] text-xs font-semibold hover:bg-emerald-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {lang === 'lo' ? 'ເປີດໜ້າສັ່ງອອນລາຍລູກຄ້າ' : 'Customer Ordering Page'}
                </button>
              )}

              {!isBillVisible && activeOrder && (
                <button
                  type="button"
                  onClick={() => setIsBillVisible(true)}
                  className="h-9 px-3 rounded-lg border border-[#14532D] bg-emerald-50 text-[#14532D] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'lo'
                      ? `ສະແດງບິນ ${formatOrderDisplayLabel(activeOrder)} (${activeItemCount})`
                      : `Show Bill ${formatOrderDisplayLabel(activeOrder)} (${activeItemCount})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Unsent Orders, 1-Hour Reservation Prep Alerts, & Overdue Kitchen/Bar Alerts */}
          {(branchUnsentOrders.length > 0 || oneHourReservationAlerts.total > 0 || branchOverdueTickets.length > 0) && (
            <div className="space-y-2">
              {oneHourReservationAlerts.total > 0 && (
                <div className="bg-amber-50 border-2 border-amber-400 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-amber-950">
                  <Bell className="w-4 h-4 text-amber-600 shrink-0 animate-pulse" />
                  <span className="font-bold">
                    {lang === 'lo'
                      ? `🔔 ແຈ້ງເຕືອນຈອງໂຕະລ່ວງໜ້າ (~1 ຊົ່ວໂມງກ່ອນເຂົ້າ): ຄວນເລີ່ມປຸງແຕ່ງອາຫານ (${oneHourReservationAlerts.total})`
                      : `🔔 ~1-Hour Pre-Order Prep Alert (${oneHourReservationAlerts.total})`}
                  </span>
                  {oneHourReservationAlerts.ticketAlerts.map(({ ticket, timing }) => (
                    <span
                      key={ticket.id}
                      className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 font-semibold font-mono-num"
                    >
                      {labelTableName(lang, ticket.tableName)} · {labelStation(lang, ticket.station)} (
                      {timing.minsUntilArrival <= 0
                        ? lang === 'lo'
                          ? 'ເຖິງເວລາເຂົ້າແລ້ວ'
                          : 'Arriving now'
                        : lang === 'lo'
                          ? `ອີກ ${timing.minsUntilArrival} ນທ`
                          : `in ${timing.minsUntilArrival}m`}
                      )
                    </span>
                  ))}
                  {oneHourReservationAlerts.pendingResAlerts.map(({ res, minsUntil }) => (
                    <span
                      key={res.id}
                      className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 font-semibold font-mono-num"
                    >
                      {labelTableName(lang, res.tableName)} · {res.guestName} (
                      {minsUntil !== null && minsUntil <= 0
                        ? lang === 'lo'
                          ? 'ເຖິງເວລາເຂົ້າແລ້ວ'
                          : 'Arriving now'
                        : lang === 'lo'
                          ? `ອີກ ${minsUntil} ນທ`
                          : `in ${minsUntil}m`}
                      )
                    </span>
                  ))}
                </div>
              )}

              {branchUnsentOrders.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span className="font-bold">
                    {lang === 'lo'
                      ? `ແຈ້ງເຕືອນ: ມີ ${branchUnsentOrders.length} ບິນຍັງບໍ່ໄດ້ກົດ "ສົ່ງຄົວ/ບາ":`
                      : `Reminder: ${branchUnsentOrders.length} bill(s) not sent to Kitchen/Bar:`}
                  </span>
                  {branchUnsentOrders.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => handleOpenBill(o)}
                      className="px-2 py-0.5 rounded bg-amber-200 hover:bg-amber-300 text-amber-950 font-semibold cursor-pointer"
                    >
                      {formatOrderDisplayLabel(o)}
                    </button>
                  ))}
                </div>
              )}
              {branchOverdueTickets.length > 0 && (
                <div className="bg-red-50 border border-red-300 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-red-900">
                  <Clock className="w-4 h-4 text-red-600 shrink-0" />
                  <span className="font-bold">
                    {lang === 'lo'
                      ? `⏰ ຄົວ/ບາໃຊ້ເວລາເກີນກຳນົດ (${branchOverdueTickets.length} ລາຍການ) — ກວດສອບວ່າລືມກົດສົ່ງອອກຫຼືບໍ່:`
                      : `⏰ Kitchen/Bar overdue (${branchOverdueTickets.length} ticket(s)) — check if ready:`}
                  </span>
                  {branchOverdueTickets.map((t) => {
                    const timing = getTicketTimingInfo(t, products, nowMs);
                    return (
                      <span key={t.id} className="px-2 py-0.5 rounded bg-red-100 text-red-900 font-semibold">
                        {labelTableName(lang, t.tableName)} · {labelStation(lang, t.station)} ({timing.minsAgo}/
                        {timing.expectedMins}m)
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Table Strip — ONLY visible when Dine-in is selected */}
          {posMode === 'dine_in' && branchTables.length > 0 && (
            <>
              <WheelScrollStrip className="flex items-center gap-2 py-0.5">
                {branchTables.map((t) => {
                  const tableOrder = findOpenOrderForTable(t.id);
                  const isSelected = selectedTableId === t.id;
                  const incomingGifts = incomingGiftsByTable.get(t.id) || [];
                  const isSponsored = Boolean(tableOrder?.paidByTableName);
                  const isReserved = t.status === 'reserved';
                  const isCleaning = t.status === 'cleaning' && !tableOrder;
                  const isOccupied = !isReserved && !isCleaning && (Boolean(tableOrder) || t.status === 'occupied' || t.status === 'billing');
                  const tableUnsent = Boolean(tableOrder?.items.some((i) => !i.sentToKitchen && !i.voided));
                  const shortResBadge = formatShortReservationBadge(t.reservation);
                  const seatedGuests = tableOrder?.guestCount || t.actualGuests || (isReserved ? t.reservation?.guests : undefined);
                  const occupiedTimeStr = !isReserved && t.occupiedAtMs ? formatTimeHM(t.occupiedAtMs) : '';

                  let toneCls = 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]';
                  if (isReserved) {
                    toneCls = 'bg-indigo-950 border-indigo-950 text-white hover:bg-indigo-900';
                  } else if (isSponsored) {
                    toneCls = 'bg-emerald-700 border-emerald-800 text-white hover:bg-emerald-800';
                  } else if (isOccupied) {
                    toneCls = 'bg-amber-600 border-amber-700 text-white hover:bg-amber-700';
                  } else if (isCleaning) {
                    toneCls = 'bg-sky-100 border-sky-400 text-sky-950 hover:bg-sky-200';
                  } else if (isSelected) {
                    toneCls = 'bg-[#14532D] border-[#14532D] text-white';
                  }

                  const hasDarkBg = isReserved || isSponsored || isOccupied || (!isCleaning && isSelected);

                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectTable(t.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium shrink-0 cursor-pointer flex items-center gap-1.5 transition-colors ${toneCls} ${
                        isSelected ? 'ring-2 ring-offset-1 ring-[#14532D] shadow-sm' : ''
                      }`}
                    >
                      <span className="font-mono-num font-bold">{t.code}</span>
                      <span>{labelTableName(lang, t.name)}</span>
                      {tableOrder?.customerName && (
                        <span className={`text-[11px] ${hasDarkBg ? 'text-white/85' : 'text-[#526056]'}`}>
                          ({tableOrder.customerName})
                        </span>
                      )}
                      {isCleaning && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-700 text-white">
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>{lang === 'lo' ? 'ກຳລັງອະນາໄມ' : 'Cleaning'}</span>
                        </span>
                      )}
                      {isOccupied && seatedGuests ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/20 text-white font-mono-num">
                          <Users className="w-2.5 h-2.5" />
                          <span>{seatedGuests}</span>
                        </span>
                      ) : null}
                      {isOccupied && occupiedTimeStr && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/15 text-white/95 font-mono-num">
                          <Clock className="w-2.5 h-2.5" />
                          <span>{occupiedTimeStr}</span>
                        </span>
                      )}
                      {isReserved && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/15 text-amber-200 font-mono-num">
                          <Bell className="w-2.5 h-2.5 text-amber-300" />
                          <span>
                            {lang === 'lo' ? 'ຈອງ' : 'Res'} {shortResBadge}
                          </span>
                          {tableOrder && <span>· 🍽️</span>}
                        </span>
                      )}
                      {tableOrder && !isReserved && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            hasDarkBg ? 'bg-white/20 text-white' : 'bg-amber-200/70 text-amber-900'
                          }`}
                        >
                          {isSponsored
                            ? lang === 'lo'
                              ? 'ກິນຟຣີ·ມີຜູ້ຈ່າຍ'
                              : 'Sponsored'
                            : lang === 'lo'
                              ? 'ສັ່ງແລ້ວ'
                              : 'Open'}
                        </span>
                      )}
                      {tableUnsent && (
                        <span
                          title={lang === 'lo' ? 'ຍັງບໍ່ໄດ້ກົດສົ່ງຄົວ/ບາ' : 'Unsent items'}
                          className="text-[10px] font-bold px-1 py-0.5 rounded bg-red-100 text-red-700"
                        >
                          !
                        </span>
                      )}
                      {incomingGifts.length > 0 && (
                        <span
                          title={
                            lang === 'lo'
                              ? `ໄດ້ຮັບມອບຈາກ: ${incomingGifts.join(', ')}`
                              : `Gift from: ${incomingGifts.join(', ')}`
                          }
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            hasDarkBg ? 'bg-amber-300 text-amber-950' : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          🎁
                        </span>
                      )}
                    </button>
                  );
                })}
              </WheelScrollStrip>

              {(() => {
                const selectedTbl = branchTables.find((x) => x.id === selectedTableId);
                if (!selectedTbl || selectedTbl.status !== 'cleaning') return null;
                return (
                  <div className="bg-sky-50 border border-sky-300 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-sky-950 font-semibold">
                      <Sparkles className="w-4 h-4 text-sky-600 shrink-0" />
                      <span>
                        {lang === 'lo'
                          ? `${labelTableName(lang, selectedTbl.name)} ກຳລັງອະນາໄມໂຕະ (ລູກຄ້າອອນລາຍຈະຍັງບໍ່ເຫັນຈົນກວ່າຈະອະນາໄມແລ້ວ)`
                          : `${labelTableName(lang, selectedTbl.name)} is being cleaned (hidden from customer booking until clean)`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void markTableClean(selectedTbl.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{lang === 'lo' ? '✓ ອະນາໄມແລ້ວ' : '✓ Mark Clean'}</span>
                    </button>
                  </div>
                );
              })()}
            </>
          )}

          {/* Open Bills Strip: displays ONLY Table Name + Customer Name (no POS-xxx or phone number) */}
          {visibleBillsStrip.length > 0 && (
            <WheelScrollStrip className="flex items-center gap-2 pb-0.5">
              {visibleBillsStrip.map((o) => {
                const hasGifts = o.items.some((it) => !it.voided && it.giftedToTableNames?.length);
                const hasUnsent = o.items.some((it) => !it.voided && !it.sentToKitchen);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => handleOpenBill(o)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium shrink-0 cursor-pointer flex items-center gap-1.5 ${
                      activeOrderId === o.id && isBillVisible
                        ? 'bg-[#14532D] border-[#14532D] text-white'
                        : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                    }`}
                  >
                    <span className="font-bold">
                      {o.tableName ? labelTableName(lang, o.tableName) : labelOrderType(lang, o.orderType)}
                    </span>
                    {o.customerName && (
                      <>
                        <span className="opacity-60">·</span>
                        <span>{o.customerName}</span>
                      </>
                    )}
                    {hasUnsent && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                          activeOrderId === o.id && isBillVisible
                            ? 'bg-amber-300 text-amber-950'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {lang === 'lo' ? 'ຍັງບໍ່ສົ່ງຄົວ' : 'Unsent'}
                      </span>
                    )}
                    {o.paidByTableName && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                          activeOrderId === o.id && isBillVisible
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-100 text-[#14532D]'
                        }`}
                      >
                        {lang === 'lo'
                          ? `ກິນຟຣີ·${labelTableName(lang, o.paidByTableName)}ຈ່າຍ`
                          : `Paid by ${labelTableName(lang, o.paidByTableName)}`}
                      </span>
                    )}
                    {hasGifts && (
                      <span className="text-[10px] px-1 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                        🎁
                      </span>
                    )}
                  </button>
                );
              })}
            </WheelScrollStrip>
          )}
        </div>

        {/* Inline Online Orders & Online Table Reservations inside POS when Online mode is selected */}
        {posMode === 'online' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-sm font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ອໍເດີອອນລາຍທີ່ເຂົ້າມາໃໝ່ / ກຳລັງດຳເນີນການ' : 'Active Online Orders'} (
                  {branchActiveOnlineOrders.length})
                </h3>
              </div>
              {branchActiveOnlineOrders.length === 0 ? (
                <div className="py-5 text-center text-xs text-[#526056]">
                  {lang === 'lo' ? 'ຍັງບໍ່ມີອໍເດີອອນລາຍໃໝ່ໃນສາຂານີ້.' : 'No active online orders for this branch.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {branchActiveOnlineOrders.map((ord) => {
                    const totalOnlineQty = ord.items.reduce((s, it) => s + it.qty, 0);
                    const linkedPos = ord.linkedOrderId ? orders.find((o) => o.id === ord.linkedOrderId) : undefined;
                    const isPaidOrVerified = ord.paymentStatus === 'verified' || linkedPos?.paymentStatus === 'paid';
                    const isDelivery = ord.orderType === 'delivery';
                    const canManageOnline = can('online_orders', 'edit') || can('pos', 'edit');
                    const nextStatus: OnlineOrderStatus | null =
                      ord.status === 'received'
                        ? 'confirmed'
                        : ord.status === 'confirmed'
                          ? 'preparing'
                          : ord.status === 'preparing'
                            ? 'ready'
                            : ord.status === 'ready'
                              ? ord.orderType === 'delivery'
                                ? 'delivering'
                                : 'completed'
                              : ord.status === 'delivering'
                                ? 'completed'
                                : null;

                    return (
                      <div
                        key={ord.id}
                        className={`relative border border-l-4 rounded-xl p-3.5 space-y-2.5 ${
                          isDelivery
                            ? 'bg-amber-50/70 border-amber-300 border-l-amber-500'
                            : 'bg-sky-50/70 border-sky-300 border-l-sky-500'
                        }`}
                      >
                        {/* Total item count badge at top-right of card */}
                        <span className="absolute -top-2 right-3 px-2 py-0.5 rounded-md bg-[#14532D] text-white text-[11px] font-mono-num font-bold shadow-xs">
                          {totalOnlineQty} {lang === 'lo' ? 'ລາຍການ' : 'items'}
                        </span>

                        <div className="flex items-start justify-between gap-2 pr-14">
                          <div>
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span className="text-xs font-bold text-[#1A241E] font-mono-num">{ord.orderNumber}</span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  isDelivery
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : 'bg-sky-100 text-sky-900 border-sky-300'
                                }`}
                              >
                                {isDelivery ? <Truck className="w-3 h-3" /> : <ShoppingBag className="w-3 h-3" />}
                                {labelOrderType(lang, ord.orderType)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] font-semibold text-[#526056]">
                                {(() => {
                                  const br = branches.find((b) => b.id === ord.branchId);
                                  return br ? (lang === 'lo' ? br.nameLo : br.name) : ord.branchId;
                                })()}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#526056] font-mono-num mt-0.5">
                              {formatDateTime(ord.createdAtMs, lang)} · {labelOnlineOrderStatus(lang, ord.status)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-sm font-bold font-mono-num text-[#14532D]">
                              {formatMoney(ord.netTotal, ord.currency)}
                            </div>
                            <div
                              className={`text-[10px] font-semibold inline-flex items-center gap-1 ${
                                isPaidOrVerified ? 'text-[#15803D]' : 'text-amber-700'
                              }`}
                            >
                              {!isPaidOrVerified && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                              {labelPaymentMethod(lang, ord.paymentMethod)} ·{' '}
                              {labelPaymentStatus(lang, isPaidOrVerified ? 'verified' : ord.paymentStatus)}
                            </div>
                          </div>
                        </div>

                        <div className="text-xs text-[#1A241E] space-y-0.5">
                          <div className="font-semibold">
                            👤 {ord.customerName} · <span className="font-mono-num">{ord.customerPhone}</span>
                          </div>
                          {(ord.deliveryAddress || ord.deliveryVillage || ord.deliveryDistrict) && (
                            <div className="text-[11px] text-[#526056] flex items-start gap-1">
                              <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-[#14532D]" />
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
                        </div>

                        <div className="bg-white border border-[#E5DFD3] rounded-lg p-2 space-y-1 text-[11px]">
                          {ord.items.map((it) => (
                            <div key={it.lineId} className="flex justify-between gap-2">
                              <span>
                                <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                              </span>
                              <span className="font-mono-num">
                                {formatMoney(it.qty * (it.unitPrice + it.modifierDelta), ord.currency)}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                          <div className="flex flex-wrap gap-1.5">
                            {linkedPos && (
                              <button
                                type="button"
                                onClick={() => handleOpenBill(linkedPos)}
                                className="px-2.5 py-1 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                              >
                                {lang === 'lo' ? 'ເປີດບິນ POS' : 'Open POS Bill'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const snapshot: Order = linkedPos || {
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
                                  paidAmount: isPaidOrVerified ? ord.netTotal : 0,
                                  dueAmount: isPaidOrVerified ? 0 : ord.netTotal,
                                  cogsCost: 0,
                                  status: 'sent',
                                  paymentStatus: isPaidOrVerified ? 'paid' : 'unpaid',
                                  createdByUid: 'online',
                                  createdAtMs: ord.createdAtMs,
                                };
                                setPrintModal({
                                  kind: 'receipt',
                                  title: `${lang === 'lo' ? 'ໃບບິນອອນລາຍ' : 'Online Receipt'} · ${ord.orderNumber}`,
                                  order: snapshot,
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] text-[11px] font-semibold hover:border-[#14532D] cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ພິມບິນ' : 'Print'}</span>
                            </button>
                            {canManageOnline && !isPaidOrVerified && (
                              <button
                                type="button"
                                onClick={() => void updateOnlineOrderStatus(ord, ord.status, true)}
                                className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-[#14532D] text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
                              >
                                {lang === 'lo' ? 'ຢືນຢັນເງິນເຂົ້າ' : 'Verify Paid'}
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {canManageOnline && nextStatus && nextStatus !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => handleOnlineAdvanceStatus(ord, nextStatus)}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534] cursor-pointer"
                              >
                                <Truck className="w-3 h-3" />
                                {ord.status === 'received'
                                  ? lang === 'lo'
                                    ? 'ຢືນຢັນ & ສົ່ງຄົວ'
                                    : 'Confirm & Send KDS'
                                  : `→ ${labelOnlineOrderStatus(lang, nextStatus)}`}
                              </button>
                            )}
                            {canManageOnline && (ord.status === 'ready' || ord.status === 'delivering') && (
                              <button
                                type="button"
                                onClick={() => handleOnlineAdvanceStatus(ord, 'completed')}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold hover:bg-emerald-800 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                {lang === 'lo' ? 'ຈັດສົ່ງລູກຄ້າແລ້ວ' : 'Delivered / Done'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Online Table Reservations inside POS Online Orders Mode */}
            <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-indigo-900" />
                  <h3 className="text-sm font-bold text-[#1A241E]">
                    {lang === 'lo' ? 'ການຈອງໂຕະອອນລາຍ (ລໍຖ້າ / ອະນຸມັດແລ້ວ)' : 'Online Table Reservations'} (
                    {branchOnlineTableReservations.length})
                  </h3>
                </div>
              </div>
              {branchOnlineTableReservations.length === 0 ? (
                <div className="py-5 text-center text-xs text-[#526056]">
                  {lang === 'lo' ? 'ບໍ່ມີລາຍການຈອງໂຕະອອນລາຍໃນສາຂານີ້.' : 'No active online table reservations.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {branchOnlineTableReservations.map((res) => {
                    const scheduledMs = parseReservationDateTimeMs(res.date, res.time);
                    const isBeforeScheduledTime = Boolean(scheduledMs && nowMs < scheduledMs);
                    const hasPreOrder = (res.preOrderItems?.length || 0) > 0;
                    const hasKdsTicket = Boolean(
                      res.linkedOrderId && kitchenTickets.some((t) => t.orderId === res.linkedOrderId),
                    );
                    const canManageTables = can('tables', 'edit') || can('pos', 'create');
                    return (
                      <div
                        key={res.id}
                        className={`border rounded-xl p-3.5 space-y-2.5 ${
                          res.status === 'pending'
                            ? 'border-amber-300 bg-amber-50/60'
                            : 'border-indigo-300 bg-indigo-50/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span className="font-mono-num text-xs font-bold text-[#14532D]">
                                {res.reservationNumber}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[11px] font-bold text-[#1A241E]">
                                {res.tableCode} · {labelTableName(lang, res.tableName)}
                              </span>
                              <span className="text-[11px] text-[#526056]">{labelTableZone(lang, res.zone)}</span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] font-semibold text-[#526056]">
                                {(() => {
                                  const br = branches.find((b) => b.id === res.branchId);
                                  return br ? (lang === 'lo' ? br.nameLo : br.name) : res.branchId;
                                })()}
                              </span>
                            </div>
                            <div className="mt-1 text-xs font-bold text-[#1A241E]">
                              👤 {res.guestName} · <span className="font-mono-num">{res.guestPhone}</span>
                            </div>
                            <div className="text-[10px] text-[#526056] font-mono-num">
                              🕒 {lang === 'lo' ? 'ສົ່ງຄຳຂໍ:' : 'Requested:'} {formatDateTime(res.createdAtMs, lang)}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${
                              res.status === 'pending'
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : 'bg-indigo-100 text-indigo-950 border-indigo-300'
                            }`}
                          >
                            {labelReservationStatus(lang, res.status)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold text-[#312E81] bg-white border border-[#E5DFD3] rounded-lg px-2.5 py-1.5 font-mono-num">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-[#14532D]" />
                            {formatDateDMY(res.date)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#14532D]" />
                            {res.time}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3 text-[#14532D]" />
                            {res.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
                          </span>
                        </div>

                        {hasPreOrder && res.preOrderItems && (
                          <div className="bg-white border border-emerald-200 rounded-lg p-2 space-y-1 text-[11px]">
                            <div className="flex items-center justify-between font-bold text-[#14532D]">
                              <span>
                                🍽️ {lang === 'lo' ? `ສັ່ງລ່ວງໜ້າ (${res.preOrderItems.length})` : `Pre-order (${res.preOrderItems.length})`}
                              </span>
                              <span className="font-mono-num">
                                {formatMoney(res.preOrderTotal || 0, res.preOrderCurrency || settings.baseCurrency)}
                              </span>
                            </div>
                            {res.preOrderItems.map((it) => (
                              <div key={it.lineId} className="flex justify-between text-[10px]">
                                <span>
                                  <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                                </span>
                                <span className="font-mono-num text-[#526056]">
                                  {formatMoney(
                                    it.qty * (it.unitPrice + it.modifierDelta),
                                    res.preOrderCurrency || settings.baseCurrency,
                                  )}
                                </span>
                              </div>
                            ))}
                            <div className="pt-1 border-t border-emerald-100 flex items-center justify-between text-[10px]">
                              {hasKdsTicket ? (
                                <span className="font-bold text-[#15803D]">
                                  {lang === 'lo' ? '✓ ສົ່ງເຂົ້າຄົວ/ບາແລ້ວ' : '✓ Sent to KDS'}
                                </span>
                              ) : (
                                canManageTables && (
                                  <button
                                    type="button"
                                    onClick={() => void fireReservationPreOrderToKitchen(res)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14532D] text-white font-bold cursor-pointer"
                                  >
                                    <Send className="w-2.5 h-2.5" />
                                    <span>{lang === 'lo' ? 'ສົ່ງເຂົ້າຄົວດຽວນີ້' : 'Send KDS'}</span>
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        )}

                        {canManageTables && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-black/10">
                            {res.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => void updateTableReservationStatus(res, 'confirmed')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534] cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{lang === 'lo' ? 'ຢືນຢັນຈອງ & ລັອກໂຕະ' : 'Confirm'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                const ord = await prepareReservationOrder(res);
                                if (ord) {
                                  setPosMode('dine_in');
                                  setSelectedTableId(res.tableId);
                                  handleOpenBill(ord);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-950 text-white text-[11px] font-bold hover:bg-indigo-900 cursor-pointer"
                            >
                              <ClipboardList className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ກຽມບິນລ່ວງໜ້າ' : 'Prepare Bill'}</span>
                            </button>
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
                                setPosMode('dine_in');
                                handleSelectTable(res.tableId);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {isBeforeScheduledTime && <Lock className="w-3 h-3" />}
                              <span>{lang === 'lo' ? 'ເຂົ້ານັ່ງ · ເປີດ POS' : 'Seat & POS'}</span>
                            </button>
                            {res.status === 'confirmed' && (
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
                                onClick={() => void updateTableReservationStatus(res, 'completed')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                              >
                                {isBeforeScheduledTime && <Lock className="w-3 h-3" />}
                                <span>{lang === 'lo' ? 'ສຳເລັດ / ປ່ອຍໂຕະ' : 'Complete'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void updateTableReservationStatus(res, 'cancelled')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-200 bg-white text-red-700 text-[11px] font-semibold hover:bg-red-50 cursor-pointer ml-auto"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* History Panel or Search & Categories + Menu Grid */}
        {posMode === 'history' ? (
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#14532D]" />
                <h3 className="text-sm font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ປະຫວັດອໍເດີ / ບິນທີ່ສຳເລັດແລ້ວ' : 'Order & Bill History'} (
                  {branchCompletedOrders.length})
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={historyDate}
                    onChange={(e) => setHistoryDate(e.target.value)}
                    aria-label={lang === 'lo' ? 'ເລືອກວັນທີ' : 'Filter by date'}
                    className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num focus:outline-none focus:border-[#14532D]"
                  />
                  {historyDate && (
                    <button
                      type="button"
                      onClick={() => setHistoryDate('')}
                      className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-[11px] font-semibold text-[#526056] hover:text-[#1A241E] hover:border-[#14532D] cursor-pointer whitespace-nowrap"
                    >
                      {lang === 'lo' ? 'ທຸກວັນ' : 'All'}
                    </button>
                  )}
                </div>
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-[#526056] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder={lang === 'lo' ? 'ຄົ້ນຫາເລກບິນ, ໂຕະ, ຊື່ລູກຄ້າ...' : 'Search bill #, table, guest...'}
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs focus:outline-none focus:border-[#14532D]"
                  />
                </div>
              </div>
            </div>

            {branchCompletedOrders.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#526056]">
                {lang === 'lo' ? 'ຍັງບໍ່ມີປະຫວັດບິນທີ່ສຳເລັດໃນສາຂານີ້.' : 'No completed order history yet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[65vh] overflow-y-auto pr-0.5">
                {branchCompletedOrders.map((ord) => {
                  const activeLines = ord.items.filter((i) => !i.voided);
                  return (
                    <div
                      key={ord.id}
                      className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#1A241E] font-mono-num">
                            {ord.orderNumber} ·{' '}
                            {ord.tableName ? labelTableName(lang, ord.tableName) : labelOrderType(lang, ord.orderType)}
                          </div>
                          <div className="text-[11px] text-[#526056] font-mono-num">
                            {formatDateTime(ord.createdAtMs, lang)}
                            {ord.customerName ? ` · ${ord.customerName}` : ''}
                            {ord.customerPhone ? ` (${ord.customerPhone})` : ''}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold font-mono-num text-[#14532D]">
                            {formatMoney(ord.netTotal, ord.currency)}
                          </div>
                          <span
                            className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              ord.status === 'cancelled'
                                ? 'bg-red-100 text-red-700'
                                : ord.paymentStatus === 'paid'
                                  ? 'bg-emerald-100 text-[#14532D]'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {labelOrderStatus(lang, ord.status)} · {labelPaymentStatus(lang, ord.paymentStatus)}
                          </span>
                        </div>
                      </div>

                      <div className="bg-white border border-[#E5DFD3] rounded-lg p-2 space-y-1 text-[11px] max-h-28 overflow-y-auto">
                        {activeLines.map((it) => (
                          <div key={it.lineId} className="flex justify-between gap-2">
                            <span className="truncate">
                              <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                            </span>
                            <span className="font-mono-num shrink-0">
                              {formatMoney(
                                convertCurrency(
                                  it.qty * (it.unitPrice + it.modifierDelta),
                                  settings.baseCurrency,
                                  ord.currency,
                                  ord.exchangeRatesSnapshot,
                                ),
                                ord.currency,
                              )}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#526056] font-mono-num">
                          {activeLines.reduce((s, i) => s + i.qty, 0)} {lang === 'lo' ? 'ລາຍການ' : 'items'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {can('pos', 'edit') && (
                            <button
                              type="button"
                              onClick={async () => {
                                const reopened = await reopenOrderFromHistory(ord);
                                if (reopened) {
                                  setPosMode(
                                    reopened.tableId
                                      ? 'dine_in'
                                      : reopened.orderType === 'takeaway'
                                        ? 'takeaway'
                                        : reopened.orderType === 'delivery'
                                          ? 'delivery'
                                          : 'all',
                                  );
                                  setSelectedTableId(reopened.tableId || '');
                                  handleOpenBill(reopened);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-400 bg-amber-50 text-amber-950 text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ແກ້ໄຂບິນ' : 'Edit Bill'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setPrintModal({
                                kind: 'receipt',
                                title: `${lang === 'lo' ? 'ໃບບິນຄືນ' : 'Reprint Receipt'} · ${ord.orderNumber}`,
                                order: ord,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>{lang === 'lo' ? 'ພິມບິນຄືນ' : 'Print Receipt'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#526056] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={lang === 'lo' ? 'ຄົ້ນຫາເມນູ...' : 'Search menu...'}
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#14532D]"
            />
          </div>

          <WheelScrollStrip className="flex items-center gap-1.5 pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                selectedCat === 'all' ? 'bg-[#14532D] text-white' : 'bg-[#FAF7F2] text-[#526056] hover:text-[#1A241E]'
              }`}
            >
              {lang === 'lo' ? 'ທັງໝົດ' : 'All'}
            </button>
            {categories
              .filter((c) => c.isActive)
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                    selectedCat === cat.id
                      ? 'bg-[#14532D] text-white'
                      : 'bg-[#FAF7F2] text-[#526056] hover:text-[#1A241E]'
                  }`}
                >
                  {lang === 'lo' ? cat.nameLo : cat.name}
                </button>
              ))}
          </WheelScrollStrip>

          {/* Product Grid (3 columns on mobile, 4-5 on tablet/desktop) */}
          <div
            className={`grid gap-2 sm:gap-3 pt-1 ${
              isBillVisible ? 'grid-cols-3' : 'grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
            }`}
          >
            {filteredProducts.map((p) => {
              const price = convertCurrency(
                getProductPrice(p),
                settings.baseCurrency,
                orderCurrency,
                settings.exchangeRates,
              );
              const orderedQty = orderedQtyByProductId.get(p.id) || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openProductPicker(p)}
                  className={`relative group bg-[#FAF7F2] border rounded-lg sm:rounded-xl overflow-hidden text-left transition-colors cursor-pointer flex flex-col ${
                    orderedQty > 0
                      ? 'border-[#14532D] ring-1 ring-[#14532D]/30'
                      : 'border-[#E5DFD3] hover:border-[#14532D]'
                  }`}
                >
                  {orderedQty > 0 && (
                    <span className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 z-10 min-w-[20px] sm:min-w-[24px] h-5 sm:h-6 px-1 sm:px-1.5 rounded-md bg-[#14532D] text-white text-[10px] sm:text-xs font-mono-num font-bold inline-flex items-center justify-center shadow-sm">
                      {orderedQty}
                    </span>
                  )}
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-20 sm:h-28 object-cover"
                    />
                  ) : (
                    <div className="w-full h-20 sm:h-28 bg-[#F3EDE2] flex items-center justify-center text-[#14532D]/35">
                      {p.station === 'bar' ? (
                        <Coffee className="w-6 h-6 sm:w-8 sm:h-8" />
                      ) : (
                        <Utensils className="w-6 h-6 sm:w-8 sm:h-8" />
                      )}
                    </div>
                  )}
                  <div className="p-2 sm:p-3 flex-1 flex flex-col justify-between gap-1">
                    <div className="text-[11px] sm:text-xs font-bold text-[#1A241E] line-clamp-2 leading-tight">
                      {lang === 'lo' ? p.nameLo : p.name}
                    </div>
                    <div className="text-[11px] sm:text-sm font-bold font-mono-num text-[#14532D] mt-0.5 sm:mt-1">
                      {formatMoney(price, orderCurrency)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        )}
      </div>

      {/* Right 5 Cols: Active Bill & Actions — Collapsible / Hideable */}
      {isBillVisible && (() => {
        const hasBillTable = Boolean(activeOrder?.tableId || (posMode === 'dine_in' && selectedTableId));
        const billTable = hasBillTable
          ? branchTables.find((t) => t.id === (activeOrder?.tableId || selectedTableId))
          : undefined;
        const currentGuests = activeOrder?.guestCount || billTable?.actualGuests || draftGuestCount || 1;
        const entryMs =
          billTable?.occupiedAtMs || (billTable?.status !== 'reserved' ? activeOrder?.createdAtMs : undefined);
        const isReservedTable = billTable?.status === 'reserved';

        return (
        <div className="lg:col-span-5 bg-white border border-[#E5DFD3] rounded-xl p-5 sticky top-20 space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-[#E5DFD3] pb-3">
            <div>
              <div className="text-sm font-bold text-[#1A241E]">
                {activeOrder
                  ? activeOrder.tableName
                    ? labelTableName(lang, activeOrder.tableName)
                    : labelOrderType(lang, activeOrder.orderType)
                  : billTable
                    ? labelTableName(lang, billTable.name)
                    : lang === 'lo'
                      ? 'ບິນປັດຈຸບັນ (ໃໝ່)'
                      : 'Current Ticket'}
              </div>
              <div className="text-xs text-[#526056] font-mono-num mt-0.5 flex items-center gap-1">
                {hasBillTable ? (
                  isReservedTable ? (
                    <>
                      <Calendar className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                      <span className="font-semibold text-indigo-900">
                        {lang === 'lo'
                          ? `ຈອງລ່ວງໜ້າ: ${formatDateDMY(activeOrder?.reservationDate || billTable?.reservation?.date)} ${
                              activeOrder?.reservationTime || billTable?.reservation?.time || ''
                            }`
                          : `Reserved: ${formatDateDMY(activeOrder?.reservationDate || billTable?.reservation?.date)} ${
                              activeOrder?.reservationTime || billTable?.reservation?.time || ''
                            }`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                      <span>
                        {lang === 'lo' ? 'ເຂົ້າໂຕະ:' : 'Seated:'}{' '}
                        <strong className="text-[#1A241E]">{formatTimeHM(entryMs)}</strong>
                        {entryMs ? ` (${formatElapsedDuration(entryMs, nowMs, lang)})` : ''}
                      </span>
                    </>
                  )
                ) : activeOrder ? (
                  <span>
                    {activeOrder.orderNumber} · {formatTimeHM(activeOrder.createdAtMs)}
                  </span>
                ) : (
                  <span>{lang === 'lo' ? 'ກົດເລືອກເມນູເພື່ອເລີ່ມອໍເດີ' : 'Select menu items to begin'}</span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {/* Multi-Currency Selector */}
              <div className="flex items-center gap-1 bg-[#FAF7F2] p-1 rounded-lg border border-[#E5DFD3]">
                {(['LAK', 'THB', 'USD'] as CurrencyCode[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => void switchCurrency(cur)}
                    className={`px-2 py-1 rounded text-[11px] font-mono-num font-bold cursor-pointer ${
                      (activeOrder?.currency || orderCurrency) === cur
                        ? 'bg-[#14532D] text-white'
                        : 'text-[#526056] hover:text-[#1A241E]'
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsBillVisible(false)}
                title={lang === 'lo' ? 'ຊ້ອນໜ້າຕ່າງບິນໄວ້ກ່ອນ' : 'Hide bill panel'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#526056] hover:text-[#1A241E] hover:border-[#14532D] cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ຊ້ອນບິນ' : 'Hide Bill'}</span>
              </button>
            </div>
          </div>

          {/* Compact 3-Column Guest Strip: Name | Phone | Guest Count */}
          <div className={`grid gap-2 ${hasBillTable ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}>
            <div className="relative">
              <User className="w-3.5 h-3.5 text-[#526056] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={draftCustomerName}
                onChange={(e) => setDraftCustomerName(e.target.value)}
                onBlur={() => void saveOrderCustomerContact(draftCustomerName, draftCustomerPhone)}
                placeholder={lang === 'lo' ? 'ຊື່ລູກຄ້າ' : 'Guest Name'}
                className="w-full h-8 pl-8 pr-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs focus:outline-none focus:border-[#14532D]"
              />
            </div>
            <div className="relative">
              <Phone className="w-3.5 h-3.5 text-[#526056] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={draftCustomerPhone}
                onChange={(e) => setDraftCustomerPhone(e.target.value)}
                onBlur={() => void saveOrderCustomerContact(draftCustomerName, draftCustomerPhone)}
                placeholder={lang === 'lo' ? 'ເບີໂທ' : 'Phone'}
                className="w-full h-8 pl-8 pr-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num focus:outline-none focus:border-[#14532D]"
              />
            </div>
            {hasBillTable && (
              <div className="h-8 px-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] flex items-center justify-between gap-1">
                <Users className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleAdjustBillGuestCount(Math.max(1, currentGuests - 1))}
                    className="w-5 h-5 rounded border border-[#E5DFD3] bg-white flex items-center justify-center text-[#526056] hover:text-[#1A241E] cursor-pointer"
                  >
                    <Minus className="w-2.5 h-2.5" />
                  </button>
                  <span className="px-1 text-xs font-mono-num font-bold text-[#1A241E] whitespace-nowrap">
                    {currentGuests} {lang === 'lo' ? 'ຄົນ' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleAdjustBillGuestCount(currentGuests + 1)}
                    className="w-5 h-5 rounded border border-[#E5DFD3] bg-white flex items-center justify-center text-[#526056] hover:text-[#1A241E] cursor-pointer"
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Unsent Warning & KDS Prep Status */}
          {activeOrder && unsentCount > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 text-xs text-amber-950 flex items-center justify-between gap-2">
              <span className="font-bold">
                ⚠️ {lang === 'lo'
                  ? `ຍັງບໍ່ໄດ້ກົດ "ສົ່ງຄົວ/ບາ" (${unsentCount} ລາຍການ)`
                  : `${unsentCount} unsent item(s) — press Send KDS!`}
              </span>
              <button
                type="button"
                onClick={() => void sendOrderItemsToKitchen(activeOrder)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-700 cursor-pointer shrink-0"
              >
                {lang === 'lo' ? 'ສົ່ງຄົວດຽວນີ້' : 'Send Now'}
              </button>
            </div>
          )}

          {activeOrder && activeOrderTickets.length > 0 && (
            <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-2.5 space-y-1.5 text-[11px]">
              <div className="font-bold text-[#526056]">
                {lang === 'lo' ? 'ສະຖານະຄົວ / ບາກາເຟ:' : 'Kitchen / Bar Status:'}
              </div>
              {activeOrderTickets.map((t) => {
                const timing = getTicketTimingInfo(t, products, nowMs);
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded ${
                      t.status === 'ready'
                        ? 'bg-emerald-50 text-[#15803D]'
                        : timing.isOverdue
                          ? 'bg-red-50 text-red-800 font-bold'
                          : timing.isWithinOneHourAlert
                            ? 'bg-amber-100 text-amber-950 font-bold'
                            : timing.isWaitingFutureWindow
                              ? 'bg-indigo-50 text-indigo-900'
                              : 'bg-amber-50 text-amber-900'
                    }`}
                  >
                    <span>
                      {labelStation(lang, t.station)} ({t.ticketNumber})
                    </span>
                    <span className="font-mono-num">
                      {t.status === 'ready'
                        ? lang === 'lo'
                          ? '✓ ສຳເລັດ / ພ້ອມເສີບ'
                          : '✓ Ready'
                        : timing.isWaitingFutureWindow
                          ? lang === 'lo'
                            ? `⏳ ຈອງລ່ວງໜ້າ ${formatDateDMY(t.reservationDate)} ${t.reservationTime || ''}`
                            : `⏳ Scheduled ${formatDateDMY(t.reservationDate)} ${t.reservationTime || ''}`
                          : timing.isWithinOneHourAlert
                            ? lang === 'lo'
                              ? `🔔 ໃກ້ຮອດເວລາຈອງ (${
                                  timing.minsUntilArrival <= 0 ? 'ເຖິງເວລາແລ້ວ' : `ອີກ ${timing.minsUntilArrival}ນທ`
                                }) — ຄວນເລີ່ມປຸງ`
                              : `🔔 Prep Window (${
                                  timing.minsUntilArrival <= 0 ? 'Now' : `in ${timing.minsUntilArrival}m`
                                })`
                            : timing.isOverdue
                              ? lang === 'lo'
                                ? `⏰ ກາຍເວລາ ${timing.minsAgo}/${timing.expectedMins}ນາທີ (ລໍຄົວກົດສົ່ງອອກ)`
                                : `⏰ Overdue ${timing.minsAgo}/${timing.expectedMins}m`
                              : lang === 'lo'
                                ? `${t.status === 'pending' ? 'ລໍຖ້າ' : 'ກຳລັງປຸງ'} (${timing.minsAgo}/${timing.expectedMins}ນາທີ)`
                                : `${t.status} (${timing.minsAgo}/${timing.expectedMins}m)`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Sponsorship / Free Meal / Covering Other Tables Banners */}
          {activeOrder?.paidByTableName && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold text-[#14532D]">
                  {lang === 'lo'
                    ? `🎁 ກິນຟຣີ · ມີໂຕະອື່ນຈ່າຍໃຫ້: ${labelTableName(lang, activeOrder.paidByTableName)}`
                    : `🎁 Free Meal · Paid by: ${labelTableName(lang, activeOrder.paidByTableName)}`}
                </div>
                {activeOrder.sponsoredNote && (
                  <div className="text-[11px] text-[#526056] mt-0.5">{activeOrder.sponsoredNote}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => void assignOrderSponsor(activeOrder, null)}
                className="px-2 py-1 rounded border border-emerald-300 bg-white text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Clear'}
              </button>
            </div>
          )}

          {sponsoredByActiveOrder.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs space-y-1">
              <div className="font-bold text-amber-900">
                {lang === 'lo'
                  ? `🤝 ກຳລັງຮັບຈ່າຍບິນໃຫ້ ${sponsoredByActiveOrder.length} ໂຕະ:`
                  : `🤝 Covering ${sponsoredByActiveOrder.length} sponsored bill(s):`}
              </div>
              {sponsoredByActiveOrder.map((sp) => (
                <div key={sp.id} className="flex items-center justify-between text-[11px] text-amber-950 font-mono-num">
                  <span>
                    {sp.tableName ? labelTableName(lang, sp.tableName) : sp.orderNumber} ({sp.orderNumber})
                  </span>
                  <span className="font-bold">{formatMoney(sp.dueAmount, sp.currency)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Order Actions Bar: Move Table / Split / Merge / Sponsor / Print */}
          {activeOrder && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setShowMoveModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-medium hover:bg-[#FAF7F2] cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ຍ້າຍໂຕະ' : 'Move'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSplitLineIds([]);
                  setSplitPayerTableId('');
                  setShowSplitModal(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-medium hover:bg-[#FAF7F2] cursor-pointer"
              >
                <Split className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ແຍກບິນ' : 'Split'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMergeModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-medium hover:bg-[#FAF7F2] cursor-pointer"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ລວມບິນ' : 'Merge'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSponsorModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-[#14532D] text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
              >
                <HandCoins className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ຈ່າຍໃຫ້ໂຕະອື່ນ' : 'Sponsor Table'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setPrintModal({
                    kind: 'receipt',
                    title: `${lang === 'lo' ? 'ໃບບິນ' : 'Receipt'} · ${activeOrder.orderNumber}`,
                    order: activeOrder,
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-medium hover:bg-[#FAF7F2] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ພິມໃບບິນ' : 'Print'}</span>
              </button>
            </div>
          )}

          {/* Line Items */}
          <div className="max-h-[300px] overflow-y-auto divide-y divide-[#E5DFD3]">
            {!activeOrder || activeOrder.items.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#526056]">
                {lang === 'lo' ? 'ຍັງບໍ່ມີລາຍການອາຫານໃນບິນ' : 'No items in current ticket'}
              </div>
            ) : (
              activeOrder.items.map((item) => {
                const lineTotal = convertCurrency(
                  item.qty * (item.unitPrice + item.modifierDelta),
                  settings.baseCurrency,
                  activeOrder.currency,
                  activeOrder.exchangeRatesSnapshot,
                );
                const lineServingGroups = !item.voided ? getServingGroupsForLine(item) : [];
                return (
                  <div key={item.lineId} className={`py-2.5 flex items-start justify-between gap-2 ${item.voided ? 'opacity-45 line-through' : ''}`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="text-xs font-bold text-[#1A241E] min-w-0">
                          {lineServingGroups.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setServingEditLine(item)}
                              title={lang === 'lo' ? 'ກົດເພື່ອແກ້ໄຂຕົວເລືອກເພີ່ມ' : 'Click to edit item options'}
                              className="text-left hover:text-[#14532D] hover:underline cursor-pointer"
                            >
                              {lang === 'lo' ? item.nameLo : item.name}
                            </button>
                          ) : (
                            <span>{lang === 'lo' ? item.nameLo : item.name}</span>
                          )}
                          {item.isAddOn && !item.voided && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                              {lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'Add-on'}
                            </span>
                          )}
                          {item.sentToKitchen && !item.voided && (
                            <span className="ml-1.5 text-[10px] font-semibold text-[#15803D]">· KDS</span>
                          )}
                        </div>
                        {!item.voided && (
                          <button
                            type="button"
                            onClick={() => {
                              setGiftingLine(item);
                              setGiftTableIds(item.giftedToTableIds || []);
                            }}
                            className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-[10px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                          >
                            <Gift className="w-2.5 h-2.5" />
                            <span>{lang === 'lo' ? 'ມອບໃຫ້ໂຕະ' : 'Gift Table'}</span>
                          </button>
                        )}
                      </div>
                      {item.modifiers.length > 0 && (
                        <div className="text-[11px] text-[#526056]">
                          {item.modifiers.map((m) => m.optionName).join(', ')}
                        </div>
                      )}
                      {item.giftedToTableNames && item.giftedToTableNames.length > 0 && (
                        <div className="text-[11px] font-semibold text-amber-800 mt-0.5">
                          🎁 {lang === 'lo' ? 'ມອບໃຫ້:' : 'Gifted to:'} {item.giftedToTableNames.join(', ')}
                        </div>
                      )}
                      {item.note && <div className="text-[11px] text-amber-700">* {item.note}</div>}
                    </div>

                    {!item.voided && (
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center border border-[#E5DFD3] rounded-lg bg-[#FAF7F2]">
                          <button
                            type="button"
                            onClick={() => void updateLineQty(item.lineId, -1)}
                            className="p-1.5 text-[#526056] hover:text-[#1A241E] cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2 text-xs font-mono-num font-bold">{item.qty}</span>
                          <button
                            type="button"
                            onClick={() => void updateLineQty(item.lineId, 1)}
                            className="p-1.5 text-[#526056] hover:text-[#1A241E] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="w-20 text-right text-xs font-mono-num font-bold">
                          {formatMoney(lineTotal, activeOrder.currency)}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleVoidLine(item.lineId)}
                          title={lang === 'lo' ? 'ຍົກເລີກລາຍການ' : 'Void item'}
                          className="p-1 text-[#526056] hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Totals & Discount */}
          {activeOrder && (
            <div className="border-t border-[#E5DFD3] pt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#526056]">{lang === 'lo' ? 'ຍອດກ່ອນຫຼຸດ' : 'Subtotal'}</span>
                <span className="font-mono-num font-semibold">
                  {formatMoney(activeOrder.subtotal, activeOrder.currency)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-[#526056]">{lang === 'lo' ? 'ສ່ວນຫຼຸດ' : 'Discount'}</span>
                <FormattedNumberInput
                  value={discountInput}
                  onValueChange={(v) => void applyDiscount(v)}
                  allowDecimal={activeOrder.currency !== 'LAK'}
                  className="w-28 h-8 px-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-right font-mono-num font-semibold"
                />
              </div>

              {activeOrder.serviceChargeAmount > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-[#526056]">
                    {lang === 'lo' ? `ຄ່າບໍລິການ (${settings.serviceChargeRate}%)` : `Service (${settings.serviceChargeRate}%)`}
                  </span>
                  <span className="font-mono-num">
                    {formatMoney(activeOrder.serviceChargeAmount, activeOrder.currency)}
                  </span>
                </div>
              )}

              {activeOrder.taxAmount > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-[#526056]">
                    {lang === 'lo' ? `ອາກອນ VAT (${settings.taxRate}%)` : `VAT (${settings.taxRate}%)`}
                  </span>
                  <span className="font-mono-num">{formatMoney(activeOrder.taxAmount, activeOrder.currency)}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-[#E5DFD3] text-sm font-bold text-[#1A241E]">
                <span>{lang === 'lo' ? 'ຍອດສຸດທິ' : 'Net Total'}</span>
                <span className="font-mono-num text-base text-[#14532D]">
                  {formatMoney(activeOrder.netTotal, activeOrder.currency)}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-[#526056]">{lang === 'lo' ? 'ຮັບເງິນຈິງແລ້ວ' : 'Paid'}</span>
                <span className="font-mono-num text-[#15803D] font-semibold">
                  {formatMoney(activeOrder.paidAmount, activeOrder.currency)}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#526056]">{lang === 'lo' ? 'ຍອດຄ້າງຊຳລະ' : 'Balance Due'}</span>
                <span className="font-mono-num text-amber-700">
                  {formatMoney(activeOrder.dueAmount, activeOrder.currency)}
                </span>
              </div>
            </div>
          )}

          {/* Primary POS Actions */}
          {(() => {
            const isReservationBill = Boolean(activeOrder?.reservationId || isReservedTable);
            const isPaymentLockedByKds = Boolean(
              activeOrder &&
                activeItemCount > 0 &&
                (unsentCount > 0 ||
                  unreadyActiveTickets.length > 0 ||
                  (isReservationBill && activeOrderTickets.length === 0)),
            );
            return (
              <div className="space-y-2 pt-2">
                {isPaymentLockedByKds && (
                  <div className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                    <span>
                      {lang === 'lo'
                        ? 'ປຸ່ມຮັບຊຳລະເງິນຖືກລັອກ: ຕ້ອງສົ່ງຄົວ/ບາ ແລະ ໃຫ້ຄົວກົດຢືນຢັນ "ພ້ອມເສີບ" ໃນ KDS ກ່ອນ'
                        : 'Checkout locked: send to KDS & confirm "Ready" in Kitchen/Bar first.'}
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!activeOrder || unsentCount === 0}
                    onClick={() => activeOrder && void sendOrderItemsToKitchen(activeOrder)}
                    className="h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-[#14532D] bg-white text-[#14532D] text-xs font-bold hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {lang === 'lo' ? `ສົ່ງຄົວ/ບາ (${unsentCount})` : `Send KDS (${unsentCount})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!activeOrder || activeItemCount === 0 || isPaymentLockedByKds}
                    title={
                      isPaymentLockedByKds
                        ? lang === 'lo'
                          ? 'ຕ້ອງໃຫ້ຄົວ/ບາກົດຢືນຢັນ "ສຳເລັດ / ພ້ອມເສີບ" ກ່ອນຈຶ່ງຮັບຊຳລະເງິນໄດ້'
                          : 'Waiting for Kitchen/Bar Ready status before payment'
                        : undefined
                    }
                    onClick={openPaymentDialog}
                    className="h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isPaymentLockedByKds ? <Lock className="w-4 h-4" /> : <CreditCard className="w-4 h-4" />}
                    <span>{lang === 'lo' ? 'ຮັບຊຳລະເງິນ' : 'Checkout / Pay'}</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
        );
      })()}

      {/* Product Modifier Modal */}
      {pickingProduct && (
        <DraggableModal
          open
          onClose={() => setPickingProduct(null)}
          title={lang === 'lo' ? pickingProduct.nameLo : pickingProduct.name}
          subtitle={formatMoney(getProductPrice(pickingProduct), settings.baseCurrency)}
        >
          <div className="space-y-4">
            {getPickerGroupIdsForProduct(pickingProduct).map((gid) => {
              const grp = modifierGroups.find((g) => g.id === gid);
              if (!grp) return null;
              const chosen = selectedModifiers[gid] || [];
              return (
                <div key={gid} className="space-y-2">
                  <div className="text-xs font-bold text-[#1A241E]">
                    {lang === 'lo' ? grp.nameLo : grp.name}{' '}
                    <span className="text-[#526056] font-normal">
                      · {grp.required ? (lang === 'lo' ? 'ຈຳເປັນ' : 'Required') : lang === 'lo' ? 'ເລືອກເພີ່ມ' : 'Optional'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {grp.options.map((opt) => {
                      const active = chosen.some((c) => c.id === opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSelectedModifiers((prev) => {
                              if (!grp.multiSelect) {
                                // Toggle off if optional & already active
                                if (!grp.required && active) {
                                  const next = { ...prev };
                                  delete next[gid];
                                  return next;
                                }
                                return { ...prev, [gid]: [opt] };
                              }
                              const list = prev[gid] || [];
                              return {
                                ...prev,
                                [gid]: active ? list.filter((x) => x.id !== opt.id) : [...list, opt],
                              };
                            });
                          }}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                            active
                              ? 'bg-[#14532D] border-[#14532D] text-white'
                              : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                          }`}
                        >
                          <span>{lang === 'lo' ? opt.nameLo : opt.name}</span>
                          {opt.priceDelta > 0 && (
                            <span className="font-mono-num shrink-0 text-[11px]">
                              +{opt.priceDelta.toLocaleString()}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ໝາຍເຫດ (ເຊັ່ນ: ຫວານໜ້ອຍ, ບໍ່ໃສ່ຜັກ)' : 'Item Note'}
              </label>
              <input
                type="text"
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const flatMods: OrderItemModifier[] = [];
                for (const [gid, opts] of Object.entries(selectedModifiers)) {
                  const grp = modifierGroups.find((g) => g.id === gid);
                  for (const o of opts) {
                    flatMods.push({
                      groupName: lang === 'lo' ? grp?.nameLo || grp?.name || '' : grp?.name || '',
                      optionName: lang === 'lo' ? o.nameLo : o.name,
                      priceDelta: o.priceDelta,
                    });
                  }
                }
                void addLineItemToOrder(pickingProduct, flatMods, itemNote);
              }}
              className="w-full h-10 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#166534] cursor-pointer"
            >
              {lang === 'lo' ? 'ເພີ່ມລົງບິນ' : 'Add to Ticket'}
            </button>
          </div>
        </DraggableModal>
      )}

      {/* Dynamic Serving & Modifier Modal for Existing Cart Line */}
      {servingEditLine && activeOrder && (() => {
        const liveGroups = getServingGroupsForLine(servingEditLine);
        return (
          <DraggableModal
            open
            onClose={() => setServingEditLine(null)}
            maxWidthClass="max-w-md"
            title={
              liveGroups.length > 0
                ? liveGroups.map((g) => (lang === 'lo' ? g.nameLo : g.name)).join(' · ')
                : lang === 'lo'
                  ? 'ຕົວເລືອກເພີ່ມເຕີມ'
                  : 'Item Options'
            }
            subtitle={lang === 'lo' ? servingEditLine.nameLo : servingEditLine.name}
          >
            <div className="space-y-4">
              {liveGroups.length === 0 ? (
                <div className="text-xs text-[#526056] text-center py-4">
                  {lang === 'lo' ? 'ເມນູນີ້ຍັງບໍ່ມີກຸ່ມຕົວເລືອກເພີ່ມ.' : 'No modifier groups configured for this item.'}
                </div>
              ) : (
                liveGroups.map((grp) => (
                  <div key={grp.id} className="space-y-2">
                    <div className="text-xs font-bold text-[#1A241E]">
                      {lang === 'lo' ? grp.nameLo : grp.name}{' '}
                      <span className="text-[#526056] font-normal">
                        · {grp.required ? (lang === 'lo' ? 'ຈຳເປັນ' : 'Required') : lang === 'lo' ? 'ເລືອກເພີ່ມ' : 'Optional'}
                        {grp.multiSelect ? (lang === 'lo' ? ' (ເລືອກໄດ້ຫຼາຍ)' : ' (Multi)') : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {grp.options.map((opt) => {
                        const active = servingEditLine.modifiers.some(
                          (m) =>
                            (m.optionName === opt.nameLo || m.optionName === opt.name) &&
                            (!m.groupName || m.groupName === grp.nameLo || m.groupName === grp.name),
                        );
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void toggleQuickServingOption(servingEditLine, grp, opt)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              active
                                ? 'bg-[#14532D] border-[#14532D] text-white'
                                : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                            }`}
                          >
                            <span>{lang === 'lo' ? opt.nameLo : opt.name}</span>
                            {opt.priceDelta > 0 && (
                              <span className="font-mono-num shrink-0 text-[11px]">
                                +{opt.priceDelta.toLocaleString()}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}

              <button
                type="button"
                onClick={() => setServingEditLine(null)}
                className="w-full h-10 rounded-xl bg-[#14532D] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'lo' ? 'ສຳເລັດ' : 'Done'}
              </button>
            </div>
          </DraggableModal>
        );
      })()}

      {/* Gift Item to Other Tables Modal (e.g. Table 1 sends beer to Table 2 & 3) */}
      {giftingLine && activeOrder && (
        <DraggableModal
          open
          onClose={() => setGiftingLine(null)}
          maxWidthClass="max-w-md"
          title={lang === 'lo' ? '🎁 ມອບລາຍການນີ້ໃຫ້ໂຕະອື່ນ' : '🎁 Gift Item to Other Table(s)'}
          subtitle={`${giftingLine.qty}x ${lang === 'lo' ? giftingLine.nameLo : giftingLine.name}`}
        >
          <div className="space-y-4">
            <p className="text-xs text-[#526056]">
              {lang === 'lo'
                ? 'ເລືອກໂຕະທີ່ຕ້ອງການມອບໃຫ້ (ສາມາດເລືອກໄດ້ຫຼາຍໂຕະ ເຊັ່ນ ໂຕະ 2 ແລະ 3). ຍອດເງິນຍັງຢູ່ໃນບິນໂຕະປັດຈຸບັນ.'
                : 'Select one or more receiving tables (e.g., Table 2 & 3). Payment remains on this bill.'}
            </p>
            <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto">
              {branchTables
                .filter((t) => t.id !== activeOrder.tableId)
                .map((t) => {
                  const checked = giftTableIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        checked ? 'border-[#14532D] bg-emerald-50 text-[#14532D]' : 'border-[#E5DFD3]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setGiftTableIds((prev) =>
                            checked ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                          )
                        }
                      />
                      <span>{labelTableName(lang, t.name)}</span>
                    </label>
                  );
                })}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
              <button
                type="button"
                onClick={() => setGiftTableIds([])}
                className="px-3 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
              >
                {lang === 'lo' ? 'ລ້າງການເລືອກ' : 'Clear'}
              </button>
              <button
                type="button"
                onClick={() => void saveGiftTablesForLine()}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'lo' ? 'ບັນທຶກການມອບໃຫ້ໂຕະ' : 'Save Table Gift'}
              </button>
            </div>
          </div>
        </DraggableModal>
      )}

      {/* Sponsor / Cover Another Table's Bill Modal */}
      {showSponsorModal && activeOrder && (
        <DraggableModal
          open
          onClose={() => setShowSponsorModal(false)}
          maxWidthClass="max-w-lg"
          title={lang === 'lo' ? '🤝 ຈ່າຍບິນໃຫ້ໂຕະອື່ນ / ກິນຟຣີມີຜູ້ຈ່າຍ' : '🤝 Sponsor / Cover Another Table'}
          subtitle={`${activeOrder.orderNumber} · ${activeOrder.tableName ? labelTableName(lang, activeOrder.tableName) : labelOrderType(lang, activeOrder.orderType)}`}
        >
          <div className="space-y-5">
            {/* Option A: Have another table pay THIS order */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#14532D]">
                {lang === 'lo'
                  ? '1. ບິນນີ້ກິນຟຣີ (ໃຫ້ໂຕະອື່ນເປັນຜູ້ຮັບຈ່າຍແທນ)'
                  : '1. Mark THIS bill as Free Meal (Paid by another table)'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                {branchTables
                  .filter((t) => t.id !== activeOrder.tableId)
                  .map((t) => {
                    const payerOrd = findOpenOrderForTable(t.id);
                    const isCurrentSponsor = activeOrder.paidByTableId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={async () => {
                          await assignOrderSponsor(activeOrder, {
                            orderId: payerOrd?.id,
                            tableId: t.id,
                            tableName: t.name,
                            note: lang === 'lo' ? `ກິນຟຣີ · ຈ່າຍໂດຍ ${t.name}` : `Sponsored by ${t.name}`,
                          });
                          setShowSponsorModal(false);
                        }}
                        className={`p-2 rounded-lg border text-xs font-semibold text-left cursor-pointer ${
                          isCurrentSponsor
                            ? 'bg-[#14532D] border-[#14532D] text-white'
                            : 'bg-[#FAF7F2] border-[#E5DFD3] hover:border-[#14532D]'
                        }`}
                      >
                        <div>{labelTableName(lang, t.name)}</div>
                        <div className={`text-[10px] ${isCurrentSponsor ? 'text-emerald-200' : 'text-[#526056]'}`}>
                          {payerOrd ? payerOrd.orderNumber : lang === 'lo' ? 'ໂຕະ' : 'Table'}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Option B: Current table agrees to pay another open table's bill */}
            <div className="space-y-2 border-t border-[#E5DFD3] pt-4">
              <div className="text-xs font-bold text-amber-900">
                {lang === 'lo'
                  ? '2. ໂຕະນີ້ຂໍຈ່າຍບິນໃຫ້ໂຕະອື່ນ (ລວມຈ່າຍຕອນເກັບເງິນ ຫຼື ໝາຍໃຫ້ກິນຟຣີ)'
                  : '2. This table will pay for another open table bill'}
              </div>
              {branchOrders.filter((o) => o.id !== activeOrder.id && o.dueAmount > 0).length === 0 ? (
                <div className="text-xs text-[#526056]">
                  {lang === 'lo' ? 'ບໍ່ມີບິນໂຕະອື່ນທີ່ຄ້າງຊຳລະ' : 'No other unpaid open bills'}
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {branchOrders
                    .filter((o) => o.id !== activeOrder.id && o.dueAmount > 0)
                    .map((other) => {
                      const alreadyLinked =
                        other.paidByOrderId === activeOrder.id ||
                        (activeOrder.tableId && other.paidByTableId === activeOrder.tableId);
                      return (
                        <div
                          key={other.id}
                          className="p-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] flex items-center justify-between gap-2"
                        >
                          <div className="text-xs">
                            <div className="font-bold">
                              {other.tableName ? labelTableName(lang, other.tableName) : labelOrderType(lang, other.orderType)}{' '}
                              · <span className="font-mono-num">{other.orderNumber}</span>
                            </div>
                            <div className="font-mono-num text-[#14532D] font-bold">
                              {formatMoney(other.dueAmount, other.currency)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (alreadyLinked) {
                                await assignOrderSponsor(other, null);
                              } else {
                                await assignOrderSponsor(other, {
                                  orderId: activeOrder.id,
                                  tableId: activeOrder.tableId || activeOrder.id,
                                  tableName: activeOrder.tableName || activeOrder.orderNumber,
                                  note:
                                    lang === 'lo'
                                      ? `ກິນຟຣີ · ຈ່າຍໂດຍ ${activeOrder.tableName || activeOrder.orderNumber}`
                                      : `Paid by ${activeOrder.tableName || activeOrder.orderNumber}`,
                                });
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              alreadyLinked
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-[#14532D] text-white hover:bg-[#166534]'
                            }`}
                          >
                            {alreadyLinked
                              ? lang === 'lo'
                                ? '✓ ຮັບຈ່າຍແລ້ວ (ກົດເພື່ອຍົກເລີກ)'
                                : '✓ Linked (Unlink)'
                              : lang === 'lo'
                                ? 'ຮັບຈ່າຍໃຫ້ໂຕະນີ້'
                                : 'Cover This Bill'}
                          </button>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </DraggableModal>
      )}

      {/* Multi-Currency & Manual Payment Modal */}
      {showPayModal && activeOrder && (
        <DraggableModal
          open
          onClose={() => setShowPayModal(false)}
          title={lang === 'lo' ? 'ຮັບຊຳລະເງິນ' : 'Checkout & Payment'}
          subtitle={`${activeOrder.orderNumber} · ${lang === 'lo' ? 'ຄ້າງຊຳລະ' : 'Due'} ${formatMoney(activeOrder.dueAmount, activeOrder.currency)}`}
        >
          <div className="space-y-4">
            {activeOrder.paidByTableName && (
              <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-2.5 text-xs font-bold text-[#14532D]">
                {lang === 'lo'
                  ? `🎁 ໝາຍເຫດ: ບິນນີ້ກິນຟຣີ — ຜູ້ຮັບຈ່າຍຄື ${labelTableName(lang, activeOrder.paidByTableName)}`
                  : `🎁 Note: Sponsored / Paid by ${labelTableName(lang, activeOrder.paidByTableName)}`}
              </div>
            )}

            {sponsoredByActiveOrder.length > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2">
                <div className="text-xs font-bold text-amber-900">
                  {lang === 'lo' ? 'ລວມຈ່າຍບິນໂຕະທີ່ຮັບຜິດຊອບໃຫ້:' : 'Include sponsored table bills:'}
                </div>
                {sponsoredByActiveOrder.map((sp) => {
                  const checked = includeSponsoredIds.includes(sp.id);
                  return (
                    <label key={sp.id} className="flex items-center justify-between text-xs cursor-pointer">
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const nextIds = checked
                              ? includeSponsoredIds.filter((id) => id !== sp.id)
                              : [...includeSponsoredIds, sp.id];
                            setIncludeSponsoredIds(nextIds);
                            const nextTotal = computeCombinedDueInCurrency(payCurrency, nextIds);
                            setPayAmount(String(nextTotal));
                            setCashTendered(String(nextTotal));
                          }}
                        />
                        {sp.tableName ? labelTableName(lang, sp.tableName) : sp.orderNumber} ({sp.orderNumber})
                      </span>
                      <span className="font-mono-num font-bold">{formatMoney(sp.dueAmount, sp.currency)}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {(['cash', 'bank_transfer', 'qr'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPayMethod(m);
                    const matched = selectablePayAccounts.find((a) =>
                      m === 'cash' ? a.type === 'cash_drawer' : m === 'qr' ? a.type === 'qr' : a.type === 'bank',
                    );
                    if (matched) setPayAccountId(matched.id);
                  }}
                  className={`py-2.5 rounded-lg border text-xs font-bold cursor-pointer ${
                    payMethod === m
                      ? 'bg-[#14532D] border-[#14532D] text-white'
                      : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E]'
                  }`}
                >
                  {labelPaymentMethod(lang, m)}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ສະກຸນເງິນຮັບ' : 'Pay Currency'}
                </label>
                <select
                  value={payCurrency}
                  onChange={(e) => {
                    const nextCur = e.target.value as CurrencyCode;
                    setPayCurrency(nextCur);
                    const conv = computeCombinedDueInCurrency(nextCur, includeSponsoredIds);
                    setPayAmount(String(conv));
                    setCashTendered(String(conv));
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-sm font-mono-num font-bold"
                >
                  <option value="LAK">LAK (₭)</option>
                  <option value="THB">THB (฿)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ບັນຊີຮັບເງິນ' : 'Deposit Account'}
                </label>
                <select
                  value={payAccountId || selectablePayAccounts[0]?.id || ''}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold"
                >
                  {selectablePayAccounts.length === 0 ? (
                    <option value="">{lang === 'lo' ? 'ບໍ່ພົບບັນຊີຮັບເງິນ' : 'No accounts available'}</option>
                  ) : (
                    selectablePayAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {lang === 'lo' ? a.nameLo : a.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຍອດຕ້ອງຊຳລະ (ຮອງຮັບຈ່າຍບາງສ່ວນ) — ຍອດຄ້າງ:' : 'Payment Amount (Partial Supported) — Due:'}{' '}
                <span className="font-mono-num">{formatMoney(combinedDueInPayCurrency, payCurrency)}</span>
              </label>
              <FormattedNumberInput
                value={payAmount}
                onValueChange={setPayAmount}
                allowDecimal={payCurrency !== 'LAK'}
                className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] font-mono-num text-base font-bold"
              />
            </div>

            {payMethod === 'cash' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ເງິນທີ່ລູກຄ້າໃຫ້' : 'Cash Tendered'}
                  </label>
                  <FormattedNumberInput
                    value={cashTendered}
                    onValueChange={setCashTendered}
                    allowDecimal={payCurrency !== 'LAK'}
                    className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] font-mono-num text-sm font-bold"
                  />
                </div>
                <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-2.5 flex flex-col justify-center">
                  <span className="text-[11px] text-[#526056]">{lang === 'lo' ? 'ເງິນທອນ' : 'Change'}</span>
                  <span className="text-sm font-mono-num font-bold text-[#14532D]">
                    {formatMoney(changePreview, payCurrency)}
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເລກອ້າງອີງໂອນ / QR' : 'Transfer / QR Reference'}
                </label>
                <input
                  type="text"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  placeholder={lang === 'lo' ? 'ເລກອ້າງອີງ...' : 'Ref #...'}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            )}

            <button
              type="button"
              disabled={paySubmitting}
              onClick={() => void handleConfirmPayment()}
              className="w-full h-11 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {paySubmitting
                  ? lang === 'lo'
                    ? 'ກຳລັງບັນທຶກ & ອອກບິນ...'
                    : 'Saving & Issuing Receipt...'
                  : lang === 'lo'
                    ? 'ຢືນຢັນຮັບເງິນ'
                    : 'Verify & Confirm Payment'}
              </span>
            </button>
          </div>
        </DraggableModal>
      )}

      {/* Move Table Modal */}
      {showMoveModal && activeOrder && (
        <DraggableModal open onClose={() => setShowMoveModal(false)} title={lang === 'lo' ? 'ຍ້າຍໂຕະ' : 'Move Order to Table'}>
          <div className="grid grid-cols-2 gap-2.5">
            {branchTables
              .filter((t) => t.status === 'available')
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={async () => {
                    await moveOrderToTable(activeOrder, t);
                    setSelectedTableId(t.id);
                    setShowMoveModal(false);
                  }}
                  className="p-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] hover:border-[#14532D] text-left cursor-pointer"
                >
                  <div className="text-sm font-bold text-[#1A241E]">{labelTableName(lang, t.name)}</div>
                  <div className="text-xs text-[#526056]">
                    {labelTableZone(lang, t.zone)} · {t.seats} {lang === 'lo' ? 'ບ່ອນນັ່ງ' : 'seats'}
                  </div>
                </button>
              ))}
          </div>
        </DraggableModal>
      )}

      {/* Split Bill Modal (with optional Sponsor/Payer Table for "ກິນຢູ່ ແຕ່ມີໂຕະອື່ນຈ່າຍໃຫ້") */}
      {showSplitModal && activeOrder && (
        <DraggableModal open onClose={() => setShowSplitModal(false)} title={lang === 'lo' ? 'ແຍກບິນ (ເລືອກລາຍການທີ່ຈະແຍກ)' : 'Split Bill'}>
          <div className="space-y-3">
            {activeOrder.items
              .filter((i) => !i.voided)
              .map((it) => {
                const checked = splitLineIds.includes(it.lineId);
                return (
                  <label
                    key={it.lineId}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-[#E5DFD3] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSplitLineIds((prev) =>
                            checked ? prev.filter((x) => x !== it.lineId) : [...prev, it.lineId],
                          )
                        }
                      />
                      <span className="text-xs font-semibold">
                        {it.qty}x {lang === 'lo' ? it.nameLo : it.name}
                      </span>
                    </div>
                  </label>
                );
              })}

            <div className="border-t border-[#E5DFD3] pt-3 space-y-1.5">
              <label className="block text-xs font-semibold text-[#526056]">
                {lang === 'lo'
                  ? 'ກໍລະນີກິນຢູ່ ແຕ່ມີໂຕະອື່ນຈ່າຍໃຫ້ (ເລືອກໂຕະຜູ້ຈ່າຍ)'
                  : 'Optional: Paid by Another Table (Still Dining)'}
              </label>
              <select
                value={splitPayerTableId}
                onChange={(e) => setSplitPayerTableId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold"
              >
                <option value="">
                  {lang === 'lo' ? '-- ແຍກເປັນບິນທຳມະດາ (ຈ່າຍເອງ) --' : '-- Standard Split (Self-pay) --'}
                </option>
                {branchTables
                  .filter((t) => t.id !== activeOrder.tableId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {lang === 'lo' ? `ໃຫ້ ${labelTableName(lang, t.name)} ຈ່າຍໃຫ້` : `Paid by ${labelTableName(lang, t.name)}`}
                    </option>
                  ))}
              </select>
            </div>

            <button
              type="button"
              disabled={splitLineIds.length === 0 || splitLineIds.length >= activeOrder.items.filter((i) => !i.voided).length}
              onClick={async () => {
                const payerTbl = splitPayerTableId ? branchTables.find((t) => t.id === splitPayerTableId) : undefined;
                const payerOrd = payerTbl ? findOpenOrderForTable(payerTbl.id) : undefined;
                await splitOrderItems(
                  activeOrder,
                  splitLineIds,
                  payerTbl
                    ? {
                        orderId: payerOrd?.id,
                        tableId: payerTbl.id,
                        tableName: payerTbl.name,
                        note:
                          lang === 'lo'
                            ? `ກິນຢູ່ · ຈ່າຍໂດຍ ${payerTbl.name}`
                            : `Still dining · Paid by ${payerTbl.name}`,
                      }
                    : undefined,
                );
                setShowSplitModal(false);
              }}
              className="w-full h-10 rounded-xl bg-[#14532D] text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              {lang === 'lo' ? 'ຢືນຢັນແຍກບິນ' : 'Confirm Split'}
            </button>
          </div>
        </DraggableModal>
      )}

      {/* Merge Bills Modal */}
      {showMergeModal && activeOrder && (
        <DraggableModal open onClose={() => setShowMergeModal(false)} title={lang === 'lo' ? 'ລວມບິນ' : 'Merge Another Order'}>
          <div className="space-y-2.5">
            {branchOrders
              .filter((o) => o.id !== activeOrder.id)
              .map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={async () => {
                    await mergeOrders(activeOrder, o);
                    setShowMergeModal(false);
                  }}
                  className="w-full p-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] hover:border-[#14532D] flex items-center justify-between cursor-pointer"
                >
                  <div className="text-left">
                    <div className="text-xs font-bold">{formatOrderDisplayLabel(o)}</div>
                    <div className="text-[11px] text-[#526056] font-mono-num">{o.orderNumber}</div>
                  </div>
                  <div className="text-xs font-mono-num font-bold">{formatMoney(o.netTotal, o.currency)}</div>
                </button>
              ))}
          </div>
        </DraggableModal>
      )}

      {/* KDS Checkout Block Modal */}
      {kdsBlockedAlert && (
        <DraggableModal
          open
          onClose={() => setKdsBlockedAlert(null)}
          maxWidthClass="max-w-md"
          title={kdsBlockedAlert.title}
        >
          <div className="space-y-4">
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1.5 text-xs text-red-900">
              {kdsBlockedAlert.details.map((line, i) => (
                <div key={i} className={i === 0 ? 'font-bold' : 'pl-2 font-mono-num'}>
                  {i > 0 ? `• ${line}` : line}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              {activeOrder && unsentCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await sendOrderItemsToKitchen(activeOrder);
                    setKdsBlockedAlert(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
                >
                  {lang === 'lo' ? `ສົ່ງຄົວ/ບາດຽວນີ້ (${unsentCount})` : `Send to KDS (${unsentCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => setKdsBlockedAlert(null)}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'lo' ? 'ຮັບຊາບ' : 'OK'}
              </button>
            </div>
          </div>
        </DraggableModal>
      )}

      {onlinePaymentGuard && (
        <DeliveryPaymentGuardModal
          lang={lang}
          order={onlinePaymentGuard.order}
          targetStatus={onlinePaymentGuard.targetStatus}
          onConfirmPaidAndProceed={() => {
            void updateOnlineOrderStatus(onlinePaymentGuard.order, onlinePaymentGuard.targetStatus, true);
            setOnlinePaymentGuard(null);
          }}
          onProceedUnpaidCod={
            onlinePaymentGuard.order.paymentMethod === 'cash' && onlinePaymentGuard.targetStatus === 'delivering'
              ? () => {
                  void updateOnlineOrderStatus(onlinePaymentGuard.order, 'delivering', false);
                  setOnlinePaymentGuard(null);
                }
              : undefined
          }
          onCancel={() => setOnlinePaymentGuard(null)}
        />
      )}
    </div>
  );
}
