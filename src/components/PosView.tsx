import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  BookOpen,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  CreditCard,
  EyeOff,
  FileText,
  Flame,
  GitBranch,
  History,
  Lock,
  MapPin,
  Merge,
  Minus,
  Monitor,
  PauseCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
  Receipt,
  Search,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Trash2,
  Truck,
  User,
  UserPlus,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import {
  CurrencyCode,
  KitchenTicket,
  Member,
  OnlineOrder,
  Order,
  OrderItem,
  Product,
  TableReservation,
} from '../types/cafe';
import {
  calculatePointsEarned,
  convertFromBase,
  DEFAULT_EXCHANGE_RATES,
  DEFAULT_LOYALTY_CONFIG,
  formatMoney,
} from '../utils/cafeMath';
import { evaluatePromotion, findBestAutoPromotion, isPromotionActiveNow } from '../utils/promoEngine';
import { LABELS, tr } from '../constants/i18n';
import {
  formatDateTimeShort,
  formatDateYYYYMMDD,
  formatIsoToDDMMYY,
  formatTimeHHMM,
  timestampToMs,
} from '../utils/csvHelper';
import { ConfirmModal } from './ConfirmModal';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';
import { ManagerPinModal } from './ManagerPinModal';
import { PosCreditRepayModal } from './PosCreditRepayModal';
import { PosTableOpsModal } from './PosTableOpsModal';
import { PrintModal } from './PrintModal';
import { ReservationEditModal } from './ReservationEditModal';
import {
  applyMemberTitle,
  getMemberTitleBadgeClass,
  hasMemberGenderTitle,
  isGenderCompatible,
  MEMBER_TITLE_OPTIONS,
  MemberTitle,
  normalizeMemberFullName,
  parseMemberName,
  stripHonorificPrefix,
} from '../utils/memberName';
import {
  CustomerDisplayState,
  publishCustomerDisplayState,
} from '../utils/customerDisplaySync';
import {
  resolveLocalScreenBaseOrigin,
  useVerifiedPublicOrigin,
} from '../utils/shareLinks';
import { markViewDraft } from '../utils/workspaceDraft';
import {
  buildExternalDisplayPath,
  detectExtendedMonitors,
  fetchLocalDisplayAutostartStatus,
  getAutoLaunchDisplayConfig,
  openExternalDisplayWindow,
  ScreenDetailLike,
} from '../utils/displayAutoLaunch';
import { compressImageFile } from '../utils/imageHelper';
import { PosVoiceController, registerPosVoiceController } from '../utils/voiceActionBus';

interface Props {
  preselectedTableId?: string | null;
  onClearPreselectedTable?: () => void;
  preselectedOrderId?: string | null;
  onClearPreselectedOrder?: () => void;
  preselectedOnlineOrderId?: string | null;
  onClearPreselectedOnlineOrder?: () => void;
  preselectedReservationId?: string | null;
  onClearPreselectedReservation?: () => void;
  posEnterSignal?: number;
  onOpenRecipe: (productId: string) => void;
}

type BillTab = 'dine_in' | 'takeaway' | 'delivery' | 'online_booking' | 'credit' | 'all';
type KdsStage = 'unsent' | 'pending' | 'preparing' | 'ready' | 'served';

const KDS_STAGE_STYLE: Record<
  KdsStage,
  { lo: string; en: string; chipCls: string; btnCls: string }
> = {
  unsent: {
    lo: 'ຍັງບໍ່ສົ່ງ',
    en: 'Unsent',
    chipCls: 'bg-stone-100 text-stone-600 border-stone-200',
    btnCls: 'border-stone-300 bg-stone-50 text-stone-600',
  },
  pending: {
    lo: 'ລໍຖ້າຮັບ',
    en: 'Pending',
    chipCls: 'bg-amber-50 text-[#B45309] border-amber-300',
    btnCls: 'border-amber-400 bg-amber-50 text-[#B45309]',
  },
  preparing: {
    lo: 'ກຳລັງດຳເນີນ',
    en: 'Preparing',
    chipCls: 'bg-emerald-50 text-[#14532D] border-emerald-300',
    btnCls: 'border-[#14532D]/50 bg-emerald-50 text-[#14532D]',
  },
  ready: {
    lo: 'ແລ້ວພ້ອມເສີບ',
    en: 'Ready',
    chipCls: 'bg-sky-50 text-sky-800 border-sky-300',
    btnCls: 'border-sky-400 bg-sky-50 text-sky-800',
  },
  served: {
    lo: 'ເສີບແລ້ວ ✓',
    en: 'Served ✓',
    chipCls: 'bg-emerald-100 text-[#14532D] border-emerald-400',
    btnCls: 'border-emerald-400 bg-emerald-100 text-[#14532D]',
  },
};

const getSentQty = (item: OrderItem): number =>
  item.sentQty ?? (item.sentToKds ? item.qty : 0);

const getUnsentQty = (item: OrderItem): number =>
  Math.max(0, item.qty - getSentQty(item));

export const PosView: React.FC<Props> = ({
  preselectedTableId,
  onClearPreselectedTable,
  preselectedOrderId,
  onClearPreselectedOrder,
  preselectedOnlineOrderId,
  onClearPreselectedOnlineOrder,
  preselectedReservationId,
  onClearPreselectedReservation,
  posEnterSignal,
  onOpenRecipe,
}) => {
  const {
    language,
    activeBranchId,
    settings,
    categories,
    modifierGroups,
    products,
    promotions,
    tables,
    orders,
    onlineOrders,
    reservations,
    kitchenTickets,
    members,
    accounts,
    displayCurrency,
    userProfile,
    hasPermission,
    savePosOrder,
    completeOrderPayment,
    recordCreditRepayment,
    cancelOrder,
    voidCompletedOrder,
    moveOrderTable,
    mergeOrderTables,
    splitOrderToTable,
    updateOnlineOrderStatus,
    updateReservationStatus,
    updateReservationDetails,
    updateCreditOrderInfo,
    updateTableStatus,
    createMember,
    updateMember,
  } = useCafe();

  const isOwner = userProfile?.role === 'owner';
  const canCreatePos = isOwner || hasPermission('pos', 'create');
  const canEditPos = isOwner || hasPermission('pos', 'edit') || hasPermission('pos', 'create');
  const canVoidPos = isOwner || hasPermission('pos', 'delete') || hasPermission('pos', 'edit');
  const canEditMember = isOwner || hasPermission('members', 'edit');
  const canEnrollMember =
    isOwner ||
    hasPermission('members', 'create') ||
    hasPermission('members', 'edit') ||
    hasPermission('pos', 'create');

  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [billTab, setBillTab] = useState<BillTab>('dine_in');
  const [inspectedDineInTableId, setInspectedDineInTableId] = useState<string | null>(
    preselectedTableId || null
  );
  const [billCollapsed, setBillCollapsed] = useState<boolean>(
    !preselectedTableId && !preselectedOrderId
  );
  const [mobileBillOpen, setMobileBillOpen] = useState(false);
  const [focusedBillOverlay, setFocusedBillOverlay] = useState(false);
  const [billHighlighted, setBillHighlighted] = useState(false);
  const billPanelRef = useRef<HTMLDivElement | null>(null);

  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
    preselectedTableId ? 'dine_in' : 'dine_in'
  );
  const [selectedTableId, setSelectedTableId] = useState<string>(preselectedTableId || '');
  const [editingOrderId, setEditingOrderId] = useState<string | undefined>(undefined);
  const [guestCount, setGuestCount] = useState<number>(1);
  const guestDirtyOrderRef = useRef<string | null>(null);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [manualDiscount, setManualDiscount] = useState<number>(0);
  const [billNote, setBillNote] = useState<string>('');
  const autoLaunchAttemptedRef = useRef(false);
  const [screen2BlockedPrompt, setScreen2BlockedPrompt] = useState<{
    url: string;
    screenIdx: number;
    screens: ScreenDetailLike[];
  } | null>(null);
  const { verifiedPublicOrigin } = useVerifiedPublicOrigin(settings, true);

  // Promotions & Coupon state
  const [promoSelection, setPromoSelection] = useState<'auto' | 'none' | string>('auto');
  const [couponCodeInput, setCouponCodeInput] = useState<string>('');
  const [couponError, setCouponError] = useState<string | null>(null);

  // Member attachment & points redemption (unified with customerName / customerPhone)
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [justCreatedMemberId, setJustCreatedMemberId] = useState<string | null>(null);
  const [inlineEnrollOpen, setInlineEnrollOpen] = useState<boolean>(false);
  const [inlineEnrollName, setInlineEnrollName] = useState<string>('');
  const [inlineEnrollPhone, setInlineEnrollPhone] = useState<string>('');
  const [pointsToRedeem, setPointsToRedeem] = useState<number>(0);
  const [quickMemberOpen, setQuickMemberOpen] = useState(false);
  const [qmName, setQmName] = useState('');
  const [qmPhone, setQmPhone] = useState('');
  const [qmNote, setQmNote] = useState('');

  // Modifier / Customize picker (supports adding new OR editing existing cart line)
  const [modProduct, setModProduct] = useState<Product | null>(null);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [pickedMods, setPickedMods] = useState<Record<string, string[]>>({});
  const [modQty, setModQty] = useState<number>(1);
  const [modCustomNote, setModCustomNote] = useState<string>('');
  const [showAllModGroups, setShowAllModGroups] = useState<boolean>(false);

  // Payment modal (supports standard checkout, credit/debt sale, and pay-for-other-tables)
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payOrderId, setPayOrderId] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<'cash' | 'qr' | 'bank_transfer'>('cash');
  const [payCurrency, setPayCurrency] = useState<CurrencyCode>('LAK');
  const [payAccountId, setPayAccountId] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<number>(0);
  const [payRef, setPayRef] = useState('');
  const [payIsCredit, setPayIsCredit] = useState(false);
  const [creditDeposit, setCreditDeposit] = useState<number>(0);
  const [creditDueDate, setCreditDueDate] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [extraOrderIdsToPay, setExtraOrderIdsToPay] = useState<string[]>([]);
  const [payError, setPayError] = useState<string | null>(null);
  const [slipChecking, setSlipChecking] = useState(false);
  const [slipResult, setSlipResult] = useState<{
    isValidSlip: boolean;
    amount: number;
    currency: string;
    bankName?: string;
    reference?: string;
    matchesExpected: boolean;
    summaryLo: string;
  } | null>(null);
  const slipInputRef = useRef<HTMLInputElement | null>(null);

  // Table Operations modal (Move / Split / Merge / Pay for Other Table)
  const [tableOpsOpen, setTableOpsOpen] = useState(false);
  const [tableOpsInitialTab, setTableOpsInitialTab] = useState<'move' | 'split' | 'merge' | 'pay_other'>('split');

  // Hold vs Checkout-to-Credit modal & inline POS Credit Ledger state
  const [holdChoiceOpen, setHoldChoiceOpen] = useState(false);
  const [creditSearch, setCreditSearch] = useState('');
  const [repayCreditTarget, setRepayCreditTarget] = useState<Order | null>(null);
  const [selectedReservationId, setSelectedReservationId] = useState<string | null>(null);
  const [editingReservation, setEditingReservation] = useState<TableReservation | null>(null);
  const [editingCreditOrder, setEditingCreditOrder] = useState<Order | null>(null);
  const [editCrName, setEditCrName] = useState('');
  const [editCrPhone, setEditCrPhone] = useState('');
  const [editCrDueDate, setEditCrDueDate] = useState('');
  const [editCrNote, setEditCrNote] = useState('');
  const [editCrError, setEditCrError] = useState<string | null>(null);

  // Daily Bills Overview & History modal + Void completed bill modal
  const [historyOpen, setHistoryOpen] = useState(false);
  const [histDate, setHistDate] = useState<string>(() => formatDateYYYYMMDD(Date.now()));
  const [histMonth, setHistMonth] = useState<string>('');
  const [histStatus, setHistStatus] = useState<
    'all' | 'paid' | 'credit' | 'open_active' | 'reservation' | 'cancelled'
  >('all');
  const [histSearch, setHistSearch] = useState('');
  const [voidPaidTarget, setVoidPaidTarget] = useState<Order | null>(null);
  const [voidPaidReason, setVoidPaidReason] = useState('');

  // Manager PIN gate state
  const [pinPrompt, setPinPrompt] = useState<{ label: string; action: () => void } | null>(null);

  useEffect(() => {
    const unsentCart = cart.some((i) => !i.voided && !i.sentToKds);
    const activeNewBill = cart.length > 0 && !editingOrderId;
    const hasOpenFormModal =
      payModalOpen ||
      inlineEnrollOpen ||
      quickMemberOpen ||
      Boolean(modProduct) ||
      tableOpsOpen ||
      holdChoiceOpen ||
      Boolean(repayCreditTarget) ||
      Boolean(editingCreditOrder) ||
      Boolean(voidPaidTarget);
    const hasDraft = unsentCart || activeNewBill || manualDiscount > 0 || hasOpenFormModal;

    if (!hasDraft) {
      markViewDraft('pos', false);
      return;
    }

    const noteLo =
      cart.length > 0
        ? `ກຳລັງເຮັດບິນ ${cart.length} ລາຍການຄ້າງໄວ້`
        : 'ມີໜ້າຕ່າງລາຍການຄ້າງໄວ້';
    const noteEn =
      cart.length > 0
        ? `${cart.length} item${cart.length > 1 ? 's' : ''} in active bill`
        : 'Unfinished form open';

    markViewDraft('pos', true, { lo: noteLo, en: noteEn });
  }, [
    cart,
    editingOrderId,
    manualDiscount,
    payModalOpen,
    inlineEnrollOpen,
    quickMemberOpen,
    modProduct,
    tableOpsOpen,
    holdChoiceOpen,
    repayCreditTarget,
    editingCreditOrder,
    voidPaidTarget,
  ]);

  // Confirm void / cancel online modals
  const [voidConfirmOpen, setVoidConfirmOpen] = useState(false);
  const [cancelOnlineTarget, setCancelOnlineTarget] = useState<OnlineOrder | null>(null);
  const [cancelResTarget, setCancelResTarget] = useState<TableReservation | null>(null);

  const [busy, setBusy] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [printOnlineOrder, setPrintOnlineOrder] = useState<OnlineOrder | null>(null);
  const [printReservation, setPrintReservation] = useState<TableReservation | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const paidBannerHoldUntilRef = useRef<number>(0);
  const hadActiveDisplayRef = useRef<boolean>(false);
  const initialIdleClearedRef = useRef<boolean>(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const posBillAutoHideMinutes = Math.max(0, Number(settings?.posBillAutoHideMinutes || 0));
  const hasActivePosModal = Boolean(
    focusedBillOverlay ||
      payModalOpen ||
      tableOpsOpen ||
      holdChoiceOpen ||
      repayCreditTarget ||
      editingReservation ||
      editingCreditOrder ||
      voidPaidTarget ||
      pinPrompt ||
      modProduct ||
      quickMemberOpen ||
      voidConfirmOpen ||
      cancelOnlineTarget ||
      cancelResTarget ||
      historyOpen ||
      receiptOrder ||
      printOnlineOrder ||
      printReservation
  );

  useEffect(() => {
    if (posBillAutoHideMinutes <= 0 || billCollapsed || hasActivePosModal) return;
    const idleLimitMs = posBillAutoHideMinutes * 60_000;
    let lastActivity = Date.now();
    const markActive = () => {
      lastActivity = Date.now();
    };
    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'pointerdown',
      'wheel',
    ];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity >= idleLimitMs) {
        setBillCollapsed(true);
      }
    }, 2000);
    return () => {
      window.clearInterval(timer);
      events.forEach((ev) => window.removeEventListener(ev, markActive));
    };
  }, [posBillAutoHideMinutes, billCollapsed, hasActivePosModal]);

  const rates = settings?.exchangeRates || DEFAULT_EXCHANGE_RATES;
  const baseCurrency = settings?.baseCurrency || 'LAK';
  const loyalty = settings?.loyaltyConfig || DEFAULT_LOYALTY_CONFIG;

  const branchTables = useMemo(
    () => tables.filter((t) => t.branchId === activeBranchId),
    [tables, activeBranchId]
  );

  const branchAccounts = useMemo(
    () => accounts.filter((a) => a.branchId === activeBranchId),
    [accounts, activeBranchId]
  );

  const activeReservations = useMemo(
    () =>
      reservations.filter(
        (r) =>
          r.branchId === activeBranchId &&
          (r.status === 'pending' || r.status === 'confirmed')
      ),
    [reservations, activeBranchId]
  );

  // Exclude unseated (pending/confirmed) reservation linked bills from dine-in openOrders
  // so they live cleanly inside "Online / Book" until seated (no double-counting!).
  const unseatedResOrderIds = useMemo(() => {
    const set = new Set<string>();
    for (const r of activeReservations) {
      if (r.linkedOrderId) set.add(r.linkedOrderId);
    }
    return set;
  }, [activeReservations]);

  const openOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.branchId === activeBranchId &&
          (o.status === 'open' || o.status === 'sent') &&
          !unseatedResOrderIds.has(o.id)
      ),
    [orders, activeBranchId, unseatedResOrderIds]
  );

  const dineInOpenOrders = useMemo(
    () => openOrders.filter((o) => o.orderType === 'dine_in'),
    [openOrders]
  );
  const takeawayOpenOrders = useMemo(
    () => openOrders.filter((o) => o.orderType === 'takeaway'),
    [openOrders]
  );
  const deliveryOpenOrders = useMemo(
    () => openOrders.filter((o) => o.orderType === 'delivery'),
    [openOrders]
  );

  const activeOnlineOrders = useMemo(() => {
    const closedOrderIds = new Set(
      orders
        .filter(
          (ord) =>
            ord.branchId === activeBranchId &&
            (ord.status === 'completed' || ord.status === 'cancelled')
        )
        .map((ord) => ord.id)
    );
    return onlineOrders
      .filter(
        (o) =>
          o.branchId === activeBranchId &&
          o.status !== 'completed' &&
          o.status !== 'cancelled' &&
          !(o.linkedOrderId && closedOrderIds.has(o.linkedOrderId))
      )
      .slice()
      .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
  }, [onlineOrders, orders, activeBranchId]);

  const onlineReadyCount = useMemo(
    () =>
      activeOnlineOrders.filter((o) => {
        if (o.status === 'ready' || o.status === 'delivering') return true;
        if (!o.linkedOrderId) return false;
        const tks = kitchenTickets.filter((t) => t.orderId === o.linkedOrderId);
        return tks.length > 0 && tks.every((t) => t.status === 'ready' || t.status === 'served');
      }).length,
    [activeOnlineOrders, kitchenTickets]
  );

  const reservedOrderIds = useMemo(() => {
    const set = new Set<string>();
    for (const r of reservations) {
      if (
        r.branchId === activeBranchId &&
        r.linkedOrderId &&
        (r.status === 'pending' || r.status === 'confirmed' || r.status === 'seated')
      ) {
        set.add(r.linkedOrderId);
      }
    }
    return set;
  }, [reservations, activeBranchId]);

  const onlineBookingCount = activeOnlineOrders.length + activeReservations.length;
  const unifiedOnlineBookingEntries = useMemo(() => {
    const items: Array<
      | { kind: 'order'; sortMs: number; order: OnlineOrder }
      | { kind: 'reservation'; sortMs: number; reservation: TableReservation }
    > = [
      ...activeOnlineOrders.map((o) => ({
        kind: 'order' as const,
        sortMs: timestampToMs(o.createdAt) || timestampToMs(o.updatedAt) || 0,
        order: o,
      })),
      ...activeReservations.map((r) => ({
        kind: 'reservation' as const,
        sortMs: timestampToMs(r.createdAt) || timestampToMs(r.updatedAt) || 0,
        reservation: r,
      })),
    ];
    items.sort((a, b) => a.sortMs - b.sortMs);
    return items;
  }, [activeOnlineOrders, activeReservations]);
  const todayStr = formatDateYYYYMMDD(nowMs);

  // Unpaid Credit / Debt bills (synced live with Finance -> Credit / AR ledger)
  const unpaidCreditOrders = useMemo(() => {
    return orders
      .filter(
        (o) =>
          o.branchId === activeBranchId &&
          o.status === 'completed' &&
          (o.paymentStatus === 'credit' || o.paymentStatus === 'partial') &&
          (o.dueAmount || 0) > 0
      )
      .slice()
      .sort((a, b) => {
        const aOver = Boolean(a.creditDueDate && a.creditDueDate < todayStr);
        const bOver = Boolean(b.creditDueDate && b.creditDueDate < todayStr);
        if (aOver !== bOver) return aOver ? -1 : 1;
        return (
          (b.openedAtMs || timestampToMs(b.createdAt)) -
          (a.openedAtMs || timestampToMs(a.createdAt))
        );
      });
  }, [orders, activeBranchId, todayStr]);

  const totalCreditDueBase = useMemo(
    () => unpaidCreditOrders.reduce((s, o) => s + Math.max(0, o.dueAmount || 0), 0),
    [unpaidCreditOrders]
  );

  const overdueCreditCount = useMemo(
    () =>
      unpaidCreditOrders.filter((o) => Boolean(o.creditDueDate && o.creditDueDate < todayStr))
        .length,
    [unpaidCreditOrders, todayStr]
  );

  const filteredCreditOrders = useMemo(() => {
    const q = creditSearch.trim().toLowerCase();
    if (!q) return unpaidCreditOrders;
    return unpaidCreditOrders.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.memberName || '').toLowerCase().includes(q) ||
        (o.customerPhone || '').toLowerCase().includes(q) ||
        (o.tableName || '').toLowerCase().includes(q) ||
        (o.creditNote || '').toLowerCase().includes(q) ||
        (o.note || '').toLowerCase().includes(q)
    );
  }, [unpaidCreditOrders, creditSearch]);

  const openOrderIdSet = useMemo(
    () => new Set(openOrders.map((o) => o.id)),
    [openOrders]
  );

  const unlinkedActiveOnlineOrders = useMemo(
    () =>
      activeOnlineOrders.filter(
        (o) => !o.linkedOrderId || !openOrderIdSet.has(o.linkedOrderId)
      ),
    [activeOnlineOrders, openOrderIdSet]
  );

  const sortedBranchTables = useMemo(
    () =>
      branchTables
        .slice()
        .sort((a, b) =>
          (a.code || a.name).localeCompare(b.code || b.name, undefined, { numeric: true })
        ),
    [branchTables]
  );

  const branchTableIdSet = useMemo(
    () => new Set(branchTables.map((t) => t.id)),
    [branchTables]
  );

  const walkInDineInOrders = useMemo(
    () =>
      dineInOpenOrders.filter(
        (o) => !o.tableId || !branchTableIdSet.has(o.tableId)
      ),
    [dineInOpenOrders, branchTableIdSet]
  );

  const allTabsTotalCount =
    openOrders.length +
    unlinkedActiveOnlineOrders.length +
    activeReservations.length +
    unpaidCreditOrders.length;

  const displayedOpenOrders = useMemo(() => {
    if (billTab === 'dine_in') return dineInOpenOrders;
    if (billTab === 'takeaway') return takeawayOpenOrders;
    if (billTab === 'delivery') return deliveryOpenOrders;
    if (billTab === 'all') return openOrders;
    return [];
  }, [billTab, dineInOpenOrders, takeawayOpenOrders, deliveryOpenOrders, openOrders]);

  // Group KDS tickets by orderId for fast status checks
  const ticketsByOrderId = useMemo(() => {
    const map = new Map<string, KitchenTicket[]>();
    for (const t of kitchenTickets) {
      if (t.branchId !== activeBranchId) continue;
      const arr = map.get(t.orderId) || [];
      arr.push(t);
      map.set(t.orderId, arr);
    }
    return map;
  }, [kitchenTickets, activeBranchId]);

  const getOrderKdsStage = (orderId?: string): KdsStage => {
    if (!orderId) return 'unsent';
    const list = ticketsByOrderId.get(orderId);
    if (!list || list.length === 0) return 'unsent';
    if (list.some((t) => t.status === 'pending')) return 'pending';
    if (list.some((t) => t.status === 'preparing')) return 'preparing';
    if (list.some((t) => t.status === 'ready')) return 'ready';
    if (list.every((t) => t.status === 'served')) return 'served';
    return 'pending';
  };

  const getItemKdsStage = (item: OrderItem, sent: number): KdsStage => {
    if (sent <= 0 || !editingOrderId) return 'unsent';
    const list = ticketsByOrderId.get(editingOrderId);
    if (!list || list.length === 0) return currentKdsStage;
    const matched = list.filter((t) =>
      t.items.some(
        (x) =>
          (x.lineId && x.lineId === item.lineId) ||
          (x.productId === item.productId && (x.note || '') === (item.note || ''))
      )
    );
    const source = matched.length > 0 ? matched : list;
    if (source.some((t) => t.status === 'pending')) return 'pending';
    if (source.some((t) => t.status === 'preparing')) return 'preparing';
    if (source.some((t) => t.status === 'ready')) return 'ready';
    if (source.every((t) => t.status === 'served')) return 'served';
    return 'pending';
  };

  // Tables awaiting cleaning after checkout (completed ONLY from POS)
  const cleaningTables = useMemo(
    () => branchTables.filter((t) => t.status === 'cleaning'),
    [branchTables]
  );

  // Occupied or cleaning tables (hidden from new-bill table picker until cleaned)
  const occupiedTableIds = useMemo(() => {
    const set = new Set<string>();
    for (const t of branchTables) {
      if (t.status === 'occupied' || t.status === 'billing' || t.status === 'cleaning') {
        set.add(t.id);
      }
    }
    for (const o of dineInOpenOrders) {
      if (o.tableId) set.add(o.tableId);
    }
    return set;
  }, [branchTables, dineInOpenOrders]);

  const availableTablesForNewBill = useMemo(
    () => sortedBranchTables.filter((t) => !occupiedTableIds.has(t.id)),
    [sortedBranchTables, occupiedTableIds]
  );

  const activeOrder = useMemo(
    () => (editingOrderId ? orders.find((o) => o.id === editingOrderId) || null : null),
    [editingOrderId, orders]
  );

  const isViewingCreditOrder = Boolean(
    activeOrder &&
      activeOrder.status === 'completed' &&
      (activeOrder.paymentStatus === 'credit' || activeOrder.paymentStatus === 'partial') &&
      (activeOrder.dueAmount || 0) > 0
  );

  const activeReservationForBill = useMemo(() => {
    if (selectedReservationId) {
      const found = activeReservations.find((r) => r.id === selectedReservationId);
      if (found) return found;
    }
    if (editingOrderId) {
      const byOrder = activeReservations.find((r) => r.linkedOrderId === editingOrderId);
      if (byOrder) return byOrder;
    }
    return null;
  }, [selectedReservationId, editingOrderId, activeReservations]);

  const activeTable = useMemo(
    () => (selectedTableId ? branchTables.find((t) => t.id === selectedTableId) || null : null),
    [selectedTableId, branchTables]
  );

  const sortedActiveCategories = useMemo(
    () =>
      categories
        .filter((c) => c.isActive)
        .slice()
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [categories]
  );

  const groupedProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = products.filter((p) => {
      if (!p.isActive) return false;
      if (selectedCat !== 'all' && p.categoryId !== selectedCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.nameLo.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });

    const sortItems = (arr: Product[]) =>
      arr.slice().sort((a, b) => {
        const skuCmp = (a.sku || '').localeCompare(b.sku || '', undefined, { numeric: true });
        if (skuCmp !== 0) return skuCmp;
        return (a.nameLo || a.name).localeCompare(b.nameLo || b.name);
      });

    const groups: Array<{
      id: string;
      name: string;
      nameLo: string;
      items: Array<{ product: Product; seq: number }>;
    }> = [];

    const assigned = new Set<string>();
    for (const cat of sortedActiveCategories) {
      if (selectedCat !== 'all' && cat.id !== selectedCat) continue;
      // Preserve sequential 1..N index across ALL active products in the category even while searching
      const fullCatSorted = sortItems(
        products.filter((p) => p.isActive && p.categoryId === cat.id)
      );
      const seqMap = new Map<string, number>();
      fullCatSorted.forEach((p, idx) => seqMap.set(p.id, idx + 1));

      const catMatches = sortItems(matches.filter((p) => p.categoryId === cat.id));
      if (catMatches.length > 0) {
        catMatches.forEach((p) => assigned.add(p.id));
        groups.push({
          id: cat.id,
          name: cat.name,
          nameLo: cat.nameLo,
          items: catMatches.map((p) => ({ product: p, seq: seqMap.get(p.id) || 1 })),
        });
      }
    }

    const uncategorized = sortItems(matches.filter((p) => !assigned.has(p.id)));
    if (uncategorized.length > 0) {
      groups.push({
        id: '_other',
        name: 'Other',
        nameLo: 'ອື່ນໆ',
        items: uncategorized.map((p, idx) => ({ product: p, seq: idx + 1 })),
      });
    }

    return groups;
  }, [products, sortedActiveCategories, selectedCat, search]);

  const findExactMemberMatch = (name?: string, phone?: string): Member | null => {
    const cleanPhone = (phone || '').replace(/\D/g, '');
    const parsedQuery = parseMemberName(name);
    const cleanCore = parsedQuery.coreName.toLowerCase();
    const cleanRaw = (name || '').trim().toLowerCase();
    if (cleanPhone.length >= 4) {
      const byPhone = members.find(
        (m) => m.isActive !== false && (m.phone || '').replace(/\D/g, '') === cleanPhone
      );
      if (byPhone) return byPhone;
    }
    if (cleanCore.length >= 2 || cleanRaw.length >= 2) {
      const activeMembers = members.filter((m) => m.isActive !== false);
      // 1. Prefer exact full-name or same-gender core-name match first
      const exactGenderMatch = activeMembers.find((m) => {
        const pm = parseMemberName(m.name);
        const mRaw = (m.name || '').trim().toLowerCase();
        const mCore = pm.coreName.toLowerCase();
        if (cleanRaw.length >= 2 && mRaw === cleanRaw) return true;
        return (
          cleanCore.length >= 2 &&
          mCore === cleanCore &&
          parsedQuery.gender !== 'unknown' &&
          pm.gender === parsedQuery.gender
        );
      });
      if (exactGenderMatch) return exactGenderMatch;
      // 2. Only fall back to untitled/any-gender member when the query itself did NOT specify a gender
      if (parsedQuery.gender === 'unknown') {
        const compatibleMatch = activeMembers.find((m) => {
          const pm = parseMemberName(m.name);
          const mCore = pm.coreName.toLowerCase();
          return cleanCore.length >= 2 && mCore === cleanCore;
        });
        if (compatibleMatch) return compatibleMatch;
      }
    }
    return null;
  };

  const rawCustomerName = customerName.trim();
  const parsedCustomerName = parseMemberName(rawCustomerName);
  const coreCustomerName = parsedCustomerName.coreName;
  const isOnlyHonorificInput =
    rawCustomerName.length > 0 &&
    coreCustomerName.length === 0 &&
    customerPhone.replace(/\D/g, '').length < 2;

  // Live member lookup: focuses search on the REAL/core name (e.g. typing "ນ້ອຍ" shows both
  // "ທ້າວ ນ້ອຍ" & "ນາງ ນ້ອຍ"), while distinguishing explicit gender titles so typing "ນາງ ນ້ອຍ"
  // does NOT match "ທ້າວ ນ້ອຍ" as the same member.
  const matchingMembers = useMemo(() => {
    if (selectedMember || inlineEnrollOpen) return [];
    const qCore = coreCustomerName.toLowerCase();
    const qGender = parsedCustomerName.gender;
    const qNameRaw = rawCustomerName.toLowerCase();
    const qNameDigits = rawCustomerName.replace(/\D/g, '');
    const qPhoneRaw = customerPhone.trim().toLowerCase();
    const qPhoneDigits = qPhoneRaw.replace(/\D/g, '');

    const hasNameQuery = qCore.length >= 1 && qNameDigits.length < 4;
    const hasCodeQuery =
      (qNameRaw.startsWith('sb-') && qNameRaw.length >= 4) ||
      (qPhoneRaw.startsWith('sb-') && qPhoneRaw.length >= 4);
    const hasPhoneOnlyQuery = !hasNameQuery && (qPhoneDigits.length >= 4 || qNameDigits.length >= 4);
    if (!hasNameQuery && !hasCodeQuery && !hasPhoneOnlyQuery) return [];

    const scored: Array<{ member: Member; score: number }> = [];
    for (const m of members) {
      if (m.isActive === false) continue;
      const parsedM = parseMemberName(m.name);
      const mCore = parsedM.coreName.toLowerCase();
      const mGender = parsedM.gender;
      const mCode = (m.memberCode || '').trim().toLowerCase();
      const mPhoneDigits = (m.phone || '').replace(/\D/g, '');

      const exactName = hasNameQuery && mCore === qCore;
      const startsName = hasNameQuery && mCore.startsWith(qCore);
      const genderOk = isGenderCompatible(qGender, mGender);
      const sameExplicitGender = qGender !== 'unknown' && mGender === qGender;
      const hitCode =
        hasCodeQuery &&
        ((qNameRaw.length >= 4 && mCode.startsWith(qNameRaw)) ||
          (qPhoneRaw.length >= 4 && mCode.startsWith(qPhoneRaw)));

      const activePhoneDigits = qPhoneDigits.length >= 4 ? qPhoneDigits : qNameDigits;
      const exactPhone = activePhoneDigits.length >= 4 && mPhoneDigits === activePhoneDigits;
      const startsOrEndsPhone =
        activePhoneDigits.length >= 4 &&
        (mPhoneDigits.startsWith(activePhoneDigits) ||
          mPhoneDigits.endsWith(activePhoneDigits) ||
          (activePhoneDigits.length >= 6 && mPhoneDigits.includes(activePhoneDigits)));

      let matched = false;
      if (hasNameQuery) {
        // Match primarily by core name, while filtering out strictly opposite explicit gender (ທ້າວ vs ນາງ / Mr vs Ms)
        const phoneCompatible = qPhoneDigits.length < 4 || startsOrEndsPhone;
        matched = (exactName || startsName) && genderOk && phoneCompatible;
      } else if (hasCodeQuery) {
        matched = hitCode;
      } else if (hasPhoneOnlyQuery) {
        matched = exactPhone || startsOrEndsPhone;
      }

      if (matched) {
        const baseScore = exactPhone
          ? 10
          : exactName
            ? 8
            : startsName
              ? 6
              : hitCode
                ? 4
                : 2;
        const score = baseScore + (sameExplicitGender ? 1 : 0);
        scored.push({ member: m, score });
      }
    }
    scored.sort((a, b) => b.score - a.score || (b.member.points || 0) - (a.member.points || 0));
    return scored.slice(0, 8).map((s) => s.member);
  }, [
    members,
    selectedMember,
    inlineEnrollOpen,
    rawCustomerName,
    coreCustomerName,
    parsedCustomerName.gender,
    customerPhone,
  ]);

  const hasCustomerLookupInput =
    coreCustomerName.length >= 1 ||
    rawCustomerName.replace(/\D/g, '').length >= 4 ||
    customerPhone.replace(/\D/g, '').length >= 4;

  const openInlineEnroll = () => {
    const nextName = normalizeMemberFullName(rawCustomerName) || rawCustomerName;
    const parsedNext = parseMemberName(nextName);
    const rawPhone = customerPhone.trim();
    const phoneOwner =
      rawPhone.replace(/\D/g, '').length >= 4 ? findExactMemberMatch(undefined, rawPhone) : null;
    const parsedOwner = phoneOwner ? parseMemberName(phoneOwner.name) : null;
    const isDifferentOwner =
      Boolean(phoneOwner && parsedOwner) &&
      parsedNext.coreName.length > 0 &&
      (parsedOwner!.coreName.toLowerCase() !== parsedNext.coreName.toLowerCase() ||
        !isGenderCompatible(parsedNext.gender, parsedOwner!.gender));
    setInlineEnrollName(nextName);
    setInlineEnrollPhone(isDifferentOwner ? '' : rawPhone);
    if (isDifferentOwner) setCustomerPhone('');
    setInlineEnrollOpen(true);
  };

  const openQuickMemberModal = () => {
    setQmName(normalizeMemberFullName(rawCustomerName) || rawCustomerName);
    setQmPhone(customerPhone.trim());
    setQmNote('');
    setQuickMemberOpen(true);
  };

  const syncMemberToActiveOrder = async (member: Member) => {
    if (
      !editingOrderId ||
      cart.length === 0 ||
      !(canEditPos || canCreatePos) ||
      !activeOrder ||
      activeOrder.status === 'completed' ||
      activeOrder.status === 'cancelled'
    ) {
      return;
    }
    try {
      const tbl = selectedTableId ? branchTables.find((t) => t.id === selectedTableId) : undefined;
      const nextDiscPct = loyalty.enabled ? loyalty.tiers[member.tier]?.discountPct || 0 : 0;
      const nextDiscAmt = Math.round(subtotal * (nextDiscPct / 100));
      await savePosOrder({
        existingOrderId: editingOrderId,
        branchId: activeOrder?.branchId || activeBranchId,
        orderType,
        tableId: orderType === 'dine_in' && selectedTableId ? selectedTableId : undefined,
        tableName: orderType === 'dine_in' && tbl ? getTableLabel(tbl) : undefined,
        guestCount,
        member,
        customerName: member.name,
        customerPhone: member.phone,
        items: cart,
        discountAmount: manualDiscount,
        memberDiscountAmount: nextDiscAmt,
        pointsRedeemed: 0,
        pointsDiscountAmount: 0,
        sendToKitchen: false,
        skipTableSync: true,
      });
    } catch {
      // Keep member attached locally; will persist on Send to KDS or Checkout
    }
  };

  const confirmOnlineOrderNameInPos = async (
    targetOnline?: OnlineOrder | null,
    explicitSilent = false
  ): Promise<boolean> => {
    const target =
      targetOnline ||
      (editingOrderId
        ? onlineOrders.find(
            (o) =>
              o.branchId === activeBranchId &&
              o.linkedOrderId === editingOrderId &&
              o.status !== 'completed' &&
              o.status !== 'cancelled'
          ) || null
        : null);
    if (!target || target.posOpened || !canEditPos) return false;
    const tks = target.linkedOrderId
      ? kitchenTickets.filter((t) => t.orderId === target.linkedOrderId)
      : [];
    const kdsReady =
      target.status === 'ready' ||
      target.status === 'delivering' ||
      (tks.length > 0 && tks.every((t) => t.status === 'ready' || t.status === 'served'));
    if (!kdsReady) return false;
    const nextStatus: OnlineOrder['status'] =
      target.status === 'delivering' ? 'delivering' : 'ready';
    try {
      await updateOnlineOrderStatus(target.id, nextStatus, undefined, undefined, {
        posOpened: true,
      });
      if (!explicitSilent) {
        showToast(
          tr(
            language,
            `ຢືນຢັນຊື່ລູກຄ້າ ${target.orderNumber} ແລ້ວ — ປົດລັອກປຸ່ມ "ຢືນຢັນການຮັບເງິນ" ແລ້ວ!`,
            `Customer confirmed for ${target.orderNumber} — "Verify Payment" unlocked!`
          )
        );
      }
      return true;
    } catch {
      return false;
    }
  };

  const enrollNewMember = async (nameInput: string, phoneInput: string, favoriteNote?: string) => {
    if (!canEnrollMember) {
      showToast(
        tr(
          language,
          'ບັນຊີນີ້ບໍ່ມີສິດເພີ່ມສະມາຊິກໃໝ່ — ກະລຸນາໃຫ້ເຈົ້າຂອງຮ້ານເປີດສິດ',
          'No permission to register members — ask the owner to enable access'
        )
      );
      return false;
    }
    const parsedInput = parseMemberName(nameInput);
    const cleanName = parsedInput.fullName || nameInput.trim();
    const cleanPhone = phoneInput.trim();
    if (!parsedInput.coreName || cleanPhone.replace(/\D/g, '').length < 4) return false;
    if (!hasMemberGenderTitle(cleanName)) {
      setInlineEnrollName(cleanName);
      setInlineEnrollPhone(cleanPhone);
      setInlineEnrollOpen(true);
      showToast(
        tr(
          language,
          'ກະລຸນາເລືອກຄຳນຳໜ້າ (ທ້າວ / ນາງ / Mr / Ms) ກ່ອນບັນທຶກສະມາຊິກ',
          'Please select a title (ທ້າວ / ນາງ / Mr / Ms) before enrolling member'
        )
      );
      return false;
    }

    const existing = findExactMemberMatch(undefined, cleanPhone);
    if (existing) {
      const parsedExisting = parseMemberName(existing.name);
      const existingCore = parsedExisting.coreName.toLowerCase();
      const typedCore = parsedInput.coreName.toLowerCase();
      const differentPerson =
        (typedCore && existingCore && existingCore !== typedCore) ||
        !isGenderCompatible(parsedInput.gender, parsedExisting.gender);
      // NEVER silently replace a newly typed guest's name (or opposite gender e.g. ນາງ ນ້ອຍ vs ທ້າວ ນ້ອຍ) with a DIFFERENT existing member!
      if (differentPerson) {
        setInlineEnrollName(cleanName);
        setInlineEnrollPhone('');
        setInlineEnrollOpen(true);
        showToast(
          tr(
            language,
            `ເບີໂທ ${cleanPhone} ເປັນຂອງສະມາຊິກເກົ່າ "${existing.name}" ແລ້ວ — ກະລຸນາປ້ອນເບີໂທໃໝ່ຂອງ "${cleanName}"`,
            `Phone ${cleanPhone} already belongs to "${existing.name}" — please enter a new phone for "${cleanName}"`
          )
        );
        return false;
      }
      setSelectedMember(existing);
      setJustCreatedMemberId(null);
      setPointsToRedeem(0);
      setCustomerName(existing.name);
      setCustomerPhone(existing.phone);
      setInlineEnrollOpen(false);
      await syncMemberToActiveOrder(existing);
      void confirmOnlineOrderNameInPos(null, true);
      showToast(
        tr(
          language,
          `ເບີນີ້ເປັນສະມາຊິກແລ້ວ: ${existing.name}`,
          `Phone already registered to ${existing.name}`
        )
      );
      return true;
    }

    setBusy(true);
    try {
      const created = await createMember({
        name: cleanName,
        phone: cleanPhone,
        favoriteNote: favoriteNote?.trim() || undefined,
      });
      setSelectedMember(created);
      setJustCreatedMemberId(created.id);
      setPointsToRedeem(0);
      setCustomerName(created.name);
      setCustomerPhone(created.phone);
      setInlineEnrollOpen(false);
      setInlineEnrollName('');
      setInlineEnrollPhone('');
      await syncMemberToActiveOrder(created);
      void confirmOnlineOrderNameInPos(null, true);
      const ptsMsg =
        created.points > 0
          ? tr(language, ` (ຄະແນນເລີ່ມຕົ້ນ ${created.points} pts)`, ` (${created.points} starter pts)`)
          : '';
      showToast(
        tr(
          language,
          `ຮັບ "${created.name}" (${created.phone}) ເຂົ້າເປັນສະມາຊິກແລ້ວ!${ptsMsg}`,
          `Enrolled new member "${created.name}" (${created.phone})!${ptsMsg}`
        )
      );
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAssignSelectedMemberTitle = async (title: MemberTitle) => {
    if (!selectedMember || !canEditMember || busy) return;
    const nextName = applyMemberTitle(selectedMember.name, title).trim();
    if (!nextName || nextName === selectedMember.name) return;
    setBusy(true);
    try {
      await updateMember(selectedMember.id, { name: nextName });
      const updatedMem: Member = { ...selectedMember, name: nextName };
      setSelectedMember(updatedMem);
      setCustomerName(nextName);
      await syncMemberToActiveOrder(updatedMem);
      showToast(
        tr(
          language,
          `ອັບເດດຄຳນຳໜ້າເປັນ "${nextName}" ແລ້ວ!`,
          `Updated member name to "${nextName}"!`
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleInstantOrInlineEnrollMember = async () => {
    const cleanName = normalizeMemberFullName(rawCustomerName) || rawCustomerName;
    const cleanPhone = customerPhone.trim();
    if (
      coreCustomerName.length >= 1 &&
      hasMemberGenderTitle(cleanName) &&
      cleanPhone.replace(/\D/g, '').length >= 4
    ) {
      await enrollNewMember(cleanName, cleanPhone);
      return;
    }
    setInlineEnrollName(cleanName);
    setInlineEnrollPhone(cleanPhone);
    setInlineEnrollOpen(true);
  };

  // Unified Daily Bills Overview across ALL 5 bill categories (Paid, Open/Seated, Reservations, Credit, Cancelled)
  type OverviewEntry =
    | {
        kind: 'paid' | 'credit' | 'open_active' | 'cancelled';
        id: string;
        sortMs: number;
        orderNumber: string;
        label: string;
        customerInfo: string;
        qtySum: number;
        amount: number;
        dueAmount?: number;
        order: Order;
      }
    | {
        kind: 'open_active';
        id: string;
        sortMs: number;
        orderNumber: string;
        label: string;
        customerInfo: string;
        qtySum: number;
        amount: number;
        onlineOrder: OnlineOrder;
      }
    | {
        kind: 'reservation';
        id: string;
        sortMs: number;
        orderNumber: string;
        label: string;
        customerInfo: string;
        qtySum: number;
        amount: number;
        reservation: TableReservation;
      };

  const dailyBillsOverview = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    const matchesDateFilter = (ms: number, explicitDay?: string) => {
      const dayStr = explicitDay || formatDateYYYYMMDD(ms);
      const createdDayStr = ms > 0 ? formatDateYYYYMMDD(ms) : dayStr;
      if (histDate) return dayStr === histDate || createdDayStr === histDate;
      if (histMonth) return dayStr.startsWith(histMonth) || createdDayStr.startsWith(histMonth);
      return true;
    };
    const matchesSearch = (fields: Array<string | undefined>) => {
      if (!q) return true;
      return fields.some((f) => (f || '').toLowerCase().includes(q));
    };

    const allEntries: OverviewEntry[] = [];

    for (const o of orders) {
      if (o.branchId !== activeBranchId) continue;
      if ((o.status === 'open' || o.status === 'sent') && unseatedResOrderIds.has(o.id)) {
        continue;
      }
      const ms = o.openedAtMs || timestampToMs(o.createdAt) || timestampToMs(o.updatedAt);
      if (!matchesDateFilter(ms)) continue;

      const histMem = o.memberId ? members.find((m) => m.id === o.memberId) : undefined;
      const hName = o.customerName || o.memberName || histMem?.name || '';
      const hPhone = o.customerPhone || histMem?.phone || '';
      if (!matchesSearch([o.orderNumber, o.tableName, hName, hPhone])) continue;

      const qtySum = (o.items || []).reduce((s, i) => s + i.qty, 0);
      const label =
        o.tableName ||
        (o.orderType === 'takeaway'
          ? tr(language, 'ຊື້ກັບບ້ານ', 'Takeaway')
          : o.orderType === 'delivery'
          ? tr(language, 'ຈັດສົ່ງ', 'Delivery')
          : tr(language, 'ກິນທີ່ຮ້ານ', 'Dine-in'));
      const customerInfo = [hName, hPhone].filter(Boolean).join(' · ');

      let kind: 'paid' | 'credit' | 'open_active' | 'cancelled' = 'open_active';
      if (o.status === 'cancelled') {
        kind = 'cancelled';
      } else if (o.status === 'completed') {
        const isCreditDue =
          (o.paymentStatus === 'credit' || o.paymentStatus === 'partial') &&
          (o.dueAmount || 0) > 0;
        kind = isCreditDue ? 'credit' : 'paid';
      } else {
        kind = 'open_active';
      }

      allEntries.push({
        kind,
        id: `ord_${o.id}`,
        sortMs: ms,
        orderNumber: o.orderNumber,
        label,
        customerInfo,
        qtySum,
        amount: kind === 'credit' ? o.dueAmount || 0 : o.netTotal || 0,
        dueAmount: o.dueAmount,
        order: o,
      });
    }

    for (const oo of activeOnlineOrders) {
      if (oo.status !== 'received') continue;
      const ms = timestampToMs(oo.createdAt) || timestampToMs(oo.updatedAt);
      if (!matchesDateFilter(ms)) continue;
      if (!matchesSearch([oo.orderNumber, oo.customerName, oo.customerPhone])) continue;

      allEntries.push({
        kind: 'open_active',
        id: `ol_${oo.id}`,
        sortMs: ms,
        orderNumber: oo.orderNumber,
        label:
          oo.orderType === 'delivery'
            ? tr(language, 'ອອນລາຍ (ຈັດສົ່ງ)', 'Online Delivery')
            : tr(language, 'ອອນລາຍ (ຮັບເອງ)', 'Online Pickup'),
        customerInfo: [oo.customerName, oo.customerPhone].filter(Boolean).join(' · '),
        qtySum: (oo.items || []).reduce((s, i) => s + i.qty, 0),
        amount: oo.netTotal || 0,
        onlineOrder: oo,
      });
    }

    for (const r of activeReservations) {
      const ms = timestampToMs(r.createdAt) || timestampToMs(r.updatedAt);
      if (!matchesDateFilter(ms, r.date)) continue;
      if (!matchesSearch([r.reservationNumber, r.tableCode, r.tableName, r.guestName, r.guestPhone])) {
        continue;
      }
      const preItems = r.preOrderItems || [];
      const preTotal = r.preOrderTotal ?? preItems.reduce((s, i) => s + i.lineTotal, 0);

      allEntries.push({
        kind: 'reservation',
        id: `res_${r.id}`,
        sortMs: ms,
        orderNumber: r.reservationNumber,
        label: `${r.tableCode} · ${r.date.slice(5)} ${r.time}`,
        customerInfo: [r.guestName, r.guestPhone].filter(Boolean).join(' · '),
        qtySum: preItems.reduce((s, i) => s + i.qty, 0),
        amount: preTotal,
        reservation: r,
      });
    }

    allEntries.sort((a, b) => b.sortMs - a.sortMs);

    const summary = {
      paid: { count: 0, amount: 0, extraDiscount: 0 },
      open_active: { count: 0, amount: 0 },
      reservation: { count: 0, amount: 0 },
      credit: { count: 0, amount: 0 },
      cancelled: { count: 0, amount: 0 },
      totalCount: allEntries.length,
    };

    for (const item of allEntries) {
      summary[item.kind].count += 1;
      summary[item.kind].amount += item.amount;
      if (item.kind === 'paid' && 'order' in item) {
        summary.paid.extraDiscount += item.order.discountAmount || 0;
      }
    }

    const filtered =
      histStatus === 'all' ? allEntries : allEntries.filter((e) => e.kind === histStatus);

    return { entries: filtered, summary };
  }, [
    orders,
    activeOnlineOrders,
    activeReservations,
    unseatedResOrderIds,
    activeBranchId,
    members,
    histStatus,
    histDate,
    histMonth,
    histSearch,
    language,
  ]);

  const focusBillPanel = (openMobile = true) => {
    setBillCollapsed(false);
    if (openMobile) setMobileBillOpen(true);
    setBillHighlighted(true);
    window.setTimeout(() => setBillHighlighted(false), 1800);
    window.setTimeout(() => {
      if (window.innerWidth >= 768 && billPanelRef.current) {
        billPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 60);
  };

  // Load an order into the bill panel
  const loadOrderIntoPos = (
    ord: Order,
    openMobile = true,
    autoSelectMember = true,
    keepReservationId = false
  ) => {
    if (!keepReservationId) setSelectedReservationId(null);
    setEditingOrderId(ord.id);
    setOrderType(ord.orderType);
    setSelectedTableId(ord.tableId || '');
    guestDirtyOrderRef.current = null;
    setGuestCount(ord.guestCount || 1);
    const linkedMember =
      (ord.memberId ? members.find((m) => m.id === ord.memberId) || null : null) ||
      findExactMemberMatch(ord.customerName || ord.memberName, ord.customerPhone);
    setCustomerName(ord.customerName || ord.memberName || linkedMember?.name || '');
    setCustomerPhone(ord.customerPhone || linkedMember?.phone || '');
    setCart(
      ord.items.map((i) => ({
        ...i,
        sentQty: i.sentQty ?? (i.sentToKds ? i.qty : 0),
      }))
    );
    setManualDiscount(ord.discountAmount || 0);
    setBillNote(ord.note || '');
    setPromoSelection(ord.promoId ? ord.promoId : 'auto');
    setCouponCodeInput(ord.promoCode || '');
    setCouponError(null);
    setSelectedMember(autoSelectMember ? linkedMember : null);
    setJustCreatedMemberId(null);
    setInlineEnrollOpen(false);
    setPointsToRedeem(ord.pointsRedeemed || 0);
    setBillCollapsed(false);
    if (openMobile) setMobileBillOpen(true);
  };

  // Immediately populate bill panel when accepting or clicking an OnlineOrder (no wait for snapshot tick)
  const loadOnlineOrderDirectly = (
    o: OnlineOrder,
    linkedId?: string,
    openMobile = true,
    autoSelectMember = true
  ) => {
    setSelectedReservationId(null);
    const targetId = linkedId || o.linkedOrderId;
    const existing = targetId ? orders.find((x) => x.id === targetId) : undefined;
    if (existing) {
      loadOrderIntoPos(existing, openMobile, autoSelectMember);
      return;
    }
    const matchedMem = findExactMemberMatch(o.customerName, o.customerPhone);
    setEditingOrderId(targetId);
    setOrderType(o.orderType === 'delivery' ? 'delivery' : 'takeaway');
    setSelectedTableId('');
    setGuestCount(1);
    setCustomerName(o.customerName || matchedMem?.name || '');
    setCustomerPhone(o.customerPhone || matchedMem?.phone || '');
    setCart(
      (o.items || []).map((i) => ({
        ...i,
        sentToKds: true,
        sentQty: i.qty,
      }))
    );
    setManualDiscount(0);
    setBillNote(o.note || '');
    setPromoSelection('auto');
    setCouponCodeInput(o.promoCode || '');
    setCouponError(null);
    setSelectedMember(autoSelectMember ? matchedMem : null);
    setJustCreatedMemberId(null);
    setInlineEnrollOpen(false);
    setPointsToRedeem(0);
    setBillCollapsed(false);
    if (openMobile) setMobileBillOpen(true);
  };

  // Immediately populate bill panel when clicking/confirming/seating a TableReservation (keeps cards visible by default!)
  const loadReservationDirectly = (
    r: TableReservation,
    linkedId?: string,
    keepCurrentTab = true
  ) => {
    setSelectedReservationId(keepCurrentTab ? r.id : null);
    if (!keepCurrentTab) {
      setBillTab('dine_in');
    }
    const targetId = linkedId || r.linkedOrderId;
    const existing = targetId ? orders.find((x) => x.id === targetId) : undefined;
    if (existing) {
      loadOrderIntoPos(existing, true, true, keepCurrentTab);
      return;
    }
    const matchedMem = findExactMemberMatch(r.guestName, r.guestPhone);
    setOrderType('dine_in');
    setSelectedTableId(r.tableId);
    setEditingOrderId(targetId);
    setCustomerName(r.guestName || matchedMem?.name || '');
    setCustomerPhone(r.guestPhone || matchedMem?.phone || '');
    guestDirtyOrderRef.current = null;
    setGuestCount(r.guests || 1);
    setCart(
      (r.preOrderItems || []).map((i) => ({
        ...i,
        sentToKds: Boolean(i.sentToKds),
        sentQty: i.sentQty ?? (i.sentToKds ? i.qty : 0),
      }))
    );
    setManualDiscount(0);
    setBillNote(r.note || '');
    setSelectedMember(matchedMem);
    setJustCreatedMemberId(null);
    setInlineEnrollOpen(false);
    setPointsToRedeem(0);
    setBillCollapsed(false);
    setMobileBillOpen(true);
  };

  const loadTableIntoPos = (
    tableId: string,
    prefill?: { guestName?: string; guestPhone?: string; guests?: number; preOrderItems?: OrderItem[] }
  ) => {
    setOrderType('dine_in');
    setBillTab('dine_in');
    setInspectedDineInTableId(tableId || null);
    setSelectedTableId(tableId);
    setBillCollapsed(false);
    if (!tableId) {
      setEditingOrderId(undefined);
      return;
    }
    const tbl = branchTables.find((t) => t.id === tableId);
    const activeOrd =
      (tbl?.currentOrderId
        ? orders.find(
            (o) =>
              o.id === tbl.currentOrderId &&
              o.status !== 'completed' &&
              o.status !== 'cancelled'
          )
        : undefined) || dineInOpenOrders.find((o) => o.tableId === tableId);
    if (activeOrd) {
      loadOrderIntoPos(activeOrd);
      if (!activeOrd.guestCount) setGuestCount(1);
    } else {
      // If table is awaiting cleaning, keep form fresh and let staff mark cleaning done first
      if (tbl?.status === 'cleaning') {
        setEditingOrderId(undefined);
        setSelectedTableId('');
        setCart([]);
        setManualDiscount(0);
        setSelectedMember(null);
        setJustCreatedMemberId(null);
        setInlineEnrollOpen(false);
        setPointsToRedeem(0);
        setCustomerName('');
        setCustomerPhone('');
        guestDirtyOrderRef.current = null;
        setGuestCount(1);
        return;
      }
      // Only prefill reservation details when the table is actually reserved or the booking is for today
      const matchedRes =
        tbl?.status === 'reserved'
          ? activeReservations.find((r) => r.tableId === tableId)
          : activeReservations.find((r) => r.tableId === tableId && r.date === todayStr);
      // If staff started tapping items into an unassigned draft cart, attach this table without wiping items
      if (!editingOrderId && cart.length > 0 && !matchedRes && !prefill) {
        return;
      }
      const initialItems = prefill?.preOrderItems ?? matchedRes?.preOrderItems ?? [];
      const nextName = prefill?.guestName ?? matchedRes?.guestName ?? '';
      const nextPhone = prefill?.guestPhone ?? matchedRes?.guestPhone ?? '';
      const matchedMem =
        nextName || nextPhone ? findExactMemberMatch(nextName, nextPhone) : null;
      setEditingOrderId(matchedRes?.linkedOrderId);
      setCart(
        initialItems.map((i) => ({
          ...i,
          sentToKds: Boolean(i.sentToKds),
          sentQty: i.sentQty ?? (i.sentToKds ? i.qty : 0),
        }))
      );
      setManualDiscount(0);
      setSelectedMember(matchedMem);
      setJustCreatedMemberId(null);
      setInlineEnrollOpen(false);
      setPointsToRedeem(0);
      setCustomerName(nextName || matchedMem?.name || '');
      setCustomerPhone(nextPhone || matchedMem?.phone || '');
      guestDirtyOrderRef.current = null;
      setGuestCount(prefill?.guests ?? matchedRes?.guests ?? 1);
    }
  };

  // Sync preselected table from TablesView
  useEffect(() => {
    if (preselectedTableId) {
      loadTableIntoPos(preselectedTableId);
      onClearPreselectedTable?.();
    }
  }, [preselectedTableId]);

  // Sync preselected order from KdsView / OnlineOrdersView (waits briefly if Firestore snapshot is in flight)
  useEffect(() => {
    if (!preselectedOrderId) return;
    const found = orders.find((o) => o.id === preselectedOrderId);
    if (found) {
      const fromOnline = onlineOrders.find(
        (o) => o.linkedOrderId === preselectedOrderId && o.status !== 'completed' && o.status !== 'cancelled'
      );
      setBillTab(fromOnline ? 'online_booking' : found.orderType);
      loadOrderIntoPos(found);
      focusBillPanel(true);
      onClearPreselectedOrder?.();
      return;
    }
    const fromOnline = onlineOrders.find((o) => o.linkedOrderId === preselectedOrderId);
    if (fromOnline) {
      setBillTab('online_booking');
      loadOnlineOrderDirectly(fromOnline, preselectedOrderId);
      focusBillPanel(true);
      onClearPreselectedOrder?.();
      return;
    }
    const fromRes = reservations.find((r) => r.linkedOrderId === preselectedOrderId);
    if (fromRes) {
      loadReservationDirectly(fromRes, preselectedOrderId);
      focusBillPanel(true);
      onClearPreselectedOrder?.();
    }
  }, [preselectedOrderId, orders, onlineOrders, reservations]);

  // Sync preselected OnlineOrder from Bell notifications
  useEffect(() => {
    if (!preselectedOnlineOrderId) return;
    const foundOnline = onlineOrders.find((o) => o.id === preselectedOnlineOrderId);
    if (!foundOnline) return;
    setBillTab('online_booking');
    loadOnlineOrderDirectly(foundOnline, foundOnline.linkedOrderId, true, true);
    focusBillPanel(true);
    onClearPreselectedOnlineOrder?.();
  }, [preselectedOnlineOrderId, onlineOrders, orders]);

  // Sync preselected TableReservation from Bell notifications
  useEffect(() => {
    if (!preselectedReservationId) return;
    const foundRes = reservations.find((r) => r.id === preselectedReservationId);
    if (!foundRes) return;
    setBillTab('online_booking');
    loadReservationDirectly(foundRes, foundRes.linkedOrderId, true);
    focusBillPanel(true);
    onClearPreselectedReservation?.();
  }, [preselectedReservationId, reservations, orders]);

  const formatDisp = (baseAmt: number) =>
    formatMoney(convertFromBase(baseAmt, displayCurrency, rates, baseCurrency), displayCurrency);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3800);
  };

  const getTableLabel = (tbl: { code: string; name: string; nameLo?: string }) =>
    `${tbl.code} · ${language === 'lo' ? tbl.nameLo || tbl.name : tbl.name}`;

  const handleProductClick = (product: Product) => {
    if (isViewingCreditOrder) {
      showToast(
        tr(
          language,
          'ກຳລັງເບິ່ງບິນຕິດໜີ້ — ກົດ "ບິນໃໝ່" ກ່ອນເພີ່ມເມນູ',
          'Viewing a closed credit bill — click "New Bill" before adding items'
        )
      );
      return;
    }
    const linkedIds = (product.modifierGroupIds || []).filter((gid) =>
      modifierGroups.some((g) => g.id === gid)
    );
    const defs: Record<string, string[]> = {};
    for (const gid of linkedIds) {
      const grp = modifierGroups.find((g) => g.id === gid);
      if (grp && grp.required && grp.options.length > 0) {
        defs[gid] = [grp.options[0].id];
      }
    }
    setEditingLineId(null);
    setPickedMods(defs);
    setModQty(1);
    setModCustomNote('');
    setShowAllModGroups(linkedIds.length === 0 && modifierGroups.length > 0);
    setModProduct(product);
  };

  const handleEditCartItem = (item: OrderItem) => {
    const found = products.find((p) => p.id === item.productId);
    const prevModDelta = (item.modifiers || []).reduce((s, m) => s + (m.priceDelta || 0), 0);
    const targetProduct: Product = found || {
      id: item.productId,
      sku: '',
      name: item.name,
      nameLo: item.nameLo,
      categoryId: '',
      station: item.station,
      price: Math.max(0, item.unitPrice - prevModDelta),
      cost: item.unitCost || 0,
      modifierGroupIds: [],
      showOnline: true,
      isActive: true,
    };

    const linkedIds = (targetProduct.modifierGroupIds || []).filter((gid) =>
      modifierGroups.some((g) => g.id === gid)
    );
    const restored: Record<string, string[]> = {};
    const matchedOptNames = new Set<string>();
    const unmatchedModLabels: string[] = [];
    let needsAllGroups = linkedIds.length === 0 && modifierGroups.length > 0;

    for (const m of item.modifiers || []) {
      let matchedGrp = modifierGroups.find(
        (g) =>
          (g.nameLo === m.groupName || g.name === m.groupName) &&
          g.options.some((o) => o.nameLo === m.optionName || o.name === m.optionName)
      );
      if (!matchedGrp) {
        matchedGrp = modifierGroups.find((g) =>
          g.options.some((o) => o.nameLo === m.optionName || o.name === m.optionName)
        );
      }
      if (matchedGrp) {
        const opt = matchedGrp.options.find(
          (o) => o.nameLo === m.optionName || o.name === m.optionName
        );
        if (opt) {
          restored[matchedGrp.id] = [...(restored[matchedGrp.id] || []), opt.id];
          matchedOptNames.add(m.optionName);
          if (!linkedIds.includes(matchedGrp.id)) needsAllGroups = true;
          continue;
        }
      }
      if (m.optionName) unmatchedModLabels.push(m.optionName);
    }

    // Extract custom free-text note separate from matched modifier options
    let freeText = '';
    const rawNote = (item.note || '').trim();
    if (rawNote) {
      if (rawNote.includes('|')) {
        const parts = rawNote.split('|').map((s) => s.trim()).filter(Boolean);
        const modPrefix = (item.modifiers || []).map((m) => m.optionName).join(' · ');
        const tailParts = parts.filter((pt) => pt !== modPrefix);
        freeText = tailParts.join(' | ');
      } else {
        const modPrefix = (item.modifiers || []).map((m) => m.optionName).join(' · ');
        if (rawNote !== modPrefix && !matchedOptNames.has(rawNote)) {
          freeText = rawNote;
        }
      }
    }
    const mergedNoteParts = [
      ...unmatchedModLabels.filter((lbl) => !freeText.includes(lbl)),
      ...(freeText ? [freeText] : []),
    ];

    setEditingLineId(item.lineId);
    setPickedMods(restored);
    setModQty(Math.max(1, item.qty));
    setModCustomNote(mergedNoteParts.join(', '));
    setShowAllModGroups(needsAllGroups);
    setModProduct(targetProduct);
  };

  const pushItemToCart = (
    product: Product,
    mods: { groupName: string; optionName: string; priceDelta: number }[],
    qtyToAdd = 1,
    extraNote = ''
  ) => {
    setBillCollapsed(false);
    const safeQty = Math.max(1, Math.round(qtyToAdd));
    const extra = mods.reduce((s, m) => s + m.priceDelta, 0);
    const unitPrice = product.price + extra;
    const parts = [mods.map((m) => m.optionName).join(' · '), extraNote.trim()].filter(Boolean);
    const combinedNote = parts.join(' | ');

    setCart((prev) => {
      const idx = prev.findIndex(
        (i) => i.productId === product.id && (i.note || '') === combinedNote
      );
      if (idx >= 0) {
        const cur = prev[idx];
        const nextQty = cur.qty + safeQty;
        const next = [...prev];
        next[idx] = {
          ...cur,
          qty: nextQty,
          lineTotal: nextQty * cur.unitPrice,
        };
        return next;
      }
      return [
        ...prev,
        {
          lineId: `${product.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          productId: product.id,
          name: product.name,
          nameLo: product.nameLo,
          station: product.station,
          qty: safeQty,
          unitPrice,
          unitCost: product.cost || 0,
          modifiers: mods,
          ...(combinedNote ? { note: combinedNote } : {}),
          lineTotal: unitPrice * safeQty,
          sentToKds: false,
          sentQty: 0,
        },
      ];
    });
  };

  const confirmModSelection = () => {
    if (!modProduct) return;
    const activeGroupIds = showAllModGroups
      ? modifierGroups.map((g) => g.id)
      : modProduct.modifierGroupIds || [];
    const mods: { groupName: string; optionName: string; priceDelta: number }[] = [];
    for (const gid of activeGroupIds) {
      const grp = modifierGroups.find((g) => g.id === gid);
      if (!grp) continue;
      for (const oid of pickedMods[gid] || []) {
        const opt = grp.options.find((o) => o.id === oid);
        if (opt) {
          mods.push({
            groupName: language === 'lo' ? grp.nameLo : grp.name,
            optionName: language === 'lo' ? opt.nameLo : opt.name,
            priceDelta: opt.priceDelta,
          });
        }
      }
    }
    if (editingLineId) {
      const safeQty = Math.max(1, Math.round(modQty));
      const extra = mods.reduce((s, m) => s + m.priceDelta, 0);
      const unitPrice = modProduct.price + extra;
      const parts = [mods.map((m) => m.optionName).join(' · '), modCustomNote.trim()].filter(Boolean);
      const combinedNote = parts.join(' | ');
      setCart((prev) =>
        prev.map((x) => {
          if (x.lineId !== editingLineId) return x;
          const prevSent = getSentQty(x);
          const nextSent = Math.min(safeQty, prevSent);
          const updated: OrderItem = {
            ...x,
            qty: safeQty,
            unitPrice,
            modifiers: mods,
            lineTotal: unitPrice * safeQty,
            sentQty: nextSent,
            sentToKds: nextSent > 0,
          };
          if (combinedNote) {
            updated.note = combinedNote;
          } else {
            delete updated.note;
          }
          return updated;
        })
      );
      setEditingLineId(null);
      setModProduct(null);
      return;
    }

    pushItemToCart(modProduct, mods, modQty, modCustomNote);
    setModProduct(null);
  };

  // Cart item & KDS delta metrics
  const totalCartItems = cart.reduce((s, i) => s + i.qty, 0);
  const totalSentQty = cart.reduce((s, i) => s + getSentQty(i), 0);
  const totalUnsentQty = cart.reduce((s, i) => s + getUnsentQty(i), 0);
  const hasUnsentItems = totalUnsentQty > 0;
  const currentKdsStage = getOrderKdsStage(editingOrderId);

  const canSendCurrentOrder = editingOrderId ? canEditPos : canCreatePos;

  const linkedActiveOnlineOrder = useMemo(
    () =>
      editingOrderId
        ? activeOnlineOrders.find((o) => o.linkedOrderId === editingOrderId) || null
        : null,
    [editingOrderId, activeOnlineOrders]
  );

  const isOnlineAlreadyPaid = Boolean(
    linkedActiveOnlineOrder && linkedActiveOnlineOrder.paymentStatus === 'verified'
  );

  const onlineKdsDoneForBill =
    currentKdsStage === 'served' ||
    currentKdsStage === 'ready' ||
    linkedActiveOnlineOrder?.status === 'ready' ||
    linkedActiveOnlineOrder?.status === 'delivering';

  // Checkout unlocked:
  // - Regular POS bills: permitted, saved, no unsent items, all KDS tickets 'served'
  // - Online orders: permitted, saved, no unsent items, kitchen finished, and either Paid or Delivered clicked (right-hand bill opens directly)
  const isActiveOrderClosed = Boolean(
    activeOrder && (activeOrder.status === 'completed' || activeOrder.status === 'cancelled')
  );

  // Debounced live sync of guestCount changes on an already-saved open order so TablesView updates immediately
  const updateGuestCount = (nextVal: number) => {
    const clamped = Math.max(1, Math.min(40, Math.round(nextVal || 1)));
    setGuestCount(clamped);
    if (editingOrderId) {
      guestDirtyOrderRef.current = editingOrderId;
    }
  };

  useEffect(() => {
    if (
      !editingOrderId ||
      guestDirtyOrderRef.current !== editingOrderId ||
      !activeOrder ||
      activeOrder.id !== editingOrderId ||
      isActiveOrderClosed ||
      cart.length === 0 ||
      !(canEditPos || canCreatePos) ||
      busy
    ) {
      return;
    }
    if ((activeOrder.guestCount || 1) === guestCount) {
      guestDirtyOrderRef.current = null;
      return;
    }
    const timer = window.setTimeout(() => {
      if (guestDirtyOrderRef.current !== editingOrderId) return;
      guestDirtyOrderRef.current = null;
      const tbl = selectedTableId ? branchTables.find((t) => t.id === selectedTableId) : undefined;
      void savePosOrder({
        existingOrderId: editingOrderId,
        branchId: activeOrder.branchId || activeBranchId,
        orderType,
        tableId: orderType === 'dine_in' && selectedTableId ? selectedTableId : undefined,
        tableName: orderType === 'dine_in' && tbl ? getTableLabel(tbl) : undefined,
        guestCount,
        member: selectedMember,
        customerName: customerName.trim() || selectedMember?.name || undefined,
        customerPhone: customerPhone.trim() || selectedMember?.phone || undefined,
        items: cart,
        discountAmount: manualDiscount,
        memberDiscountAmount: activeOrder.memberDiscountAmount || 0,
        pointsRedeemed: activeOrder.pointsRedeemed || 0,
        pointsDiscountAmount: activeOrder.pointsDiscountAmount || 0,
        sendToKitchen: false,
      }).catch(() => {});
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    guestCount,
    editingOrderId,
    activeOrder,
    isActiveOrderClosed,
    cart,
    canEditPos,
    canCreatePos,
    busy,
    selectedTableId,
    branchTables,
    activeBranchId,
    orderType,
    selectedMember,
    customerName,
    customerPhone,
    manualDiscount,
    savePosOrder,
  ]);

  const currentOrderTickets = useMemo(
    () => (editingOrderId ? ticketsByOrderId.get(editingOrderId) || [] : []),
    [editingOrderId, ticketsByOrderId]
  );
  const hasAnyKdsCompleted = currentOrderTickets.some(
    (t) => t.status === 'ready' || t.status === 'served'
  );
  const hasAnyKdsIncomplete = currentOrderTickets.some(
    (t) => t.status === 'pending' || t.status === 'preparing'
  );

  const canCheckout =
    !busy &&
    canEditPos &&
    !isActiveOrderClosed &&
    cart.length > 0 &&
    Boolean(editingOrderId) &&
    !hasUnsentItems &&
    (linkedActiveOnlineOrder
      ? onlineKdsDoneForBill &&
        (linkedActiveOnlineOrder.paymentStatus === 'verified' ||
          Boolean(linkedActiveOnlineOrder.handedOver))
      : currentKdsStage === 'served' || currentKdsStage === 'ready' || hasAnyKdsCompleted);

  const checkoutBlockReason = useMemo(() => {
    if (cart.length === 0 || canCheckout) return null;
    if (!editingOrderId && !canCreatePos) {
      return tr(
        language,
        'ໂໝດເບິ່ງຢ່າງດຽວ — ບັນຊີນີ້ບໍ່ມີສິດເປີດບິນໃໝ່ (ຕ້ອງເປີດສິດ "ເພີ່ມ" ໃນ POS)',
        'View-only — no permission to create new POS orders'
      );
    }
    if (editingOrderId && !canEditPos) {
      return tr(
        language,
        'ໂໝດເບິ່ງຢ່າງດຽວ — ບັນຊີນີ້ບໍ່ມີສິດແກ້ໄຂ ຫຼື ເກັບເງິນ',
        'View-only — no permission to edit or checkout orders'
      );
    }
    if (!editingOrderId || (hasUnsentItems && totalSentQty === 0)) {
      return tr(
        language,
        'ກະລຸນາກົດ "ສົ່ງຄົວ / ບາ" ກ່ອນຈຶ່ງເກັບເງິນໄດ້',
        'Send items to Kitchen / Bar first before checkout'
      );
    }
    if (hasUnsentItems) {
      return tr(
        language,
        `ມີລາຍການເພີ່ມໃໝ່ +${totalUnsentQty} — ກະລຸນາກົດ "ສົ່ງເພີ່ມ" ກ່ອນ`,
        `${totalUnsentQty} new item(s) not sent to KDS yet`
      );
    }
    if (linkedActiveOnlineOrder) {
      if (!onlineKdsDoneForBill) {
        return tr(
          language,
          'ອໍເດີ້ອອນລາຍ: ລໍຖ້າຈໍຄົວກົດ "ແຕ່ງສຳເລັດ" ກ່ອນ',
          'Online order: wait for KDS to finish cooking first'
        );
      }
      return tr(
        language,
        'ກົດ "ຢືນຢັນການຮັບເງິນ" ຫຼື "ຈັດສົ່ງລູກຄ້າສຳເລັດ" ໃນບັດອອນລາຍກ່ອນ',
        'Click "Verify Payment" or "Delivery Done" on the online card first'
      );
    }
    if (currentKdsStage === 'pending') {
      return tr(
        language,
        'ລໍຖ້າຄົວ/ບາຮັບອໍເດີ້ ແລະ ແຕ່ງສຳເລັດກ່ອນຈຶ່ງເກັບເງິນໄດ້',
        'Waiting for Kitchen/Bar to accept & finish items'
      );
    }
    if (currentKdsStage === 'preparing') {
      return tr(
        language,
        'ຄົວ/ບາກຳລັງດຳເນີນ — ລໍຖ້າແຕ່ງສຳເລັດກ່ອນຈຶ່ງເກັບເງິນໄດ້',
        'Preparing in KDS — checkout unlocks once ready or served'
      );
    }
    return tr(
      language,
      'ລໍຖ້າຄົວ/ບາແຕ່ງສຳເລັດກ່ອນຈຶ່ງເກັບເງິນໄດ້',
      'Waiting for KDS items to be ready or served'
    );
  }, [
    cart.length,
    canCheckout,
    canCreatePos,
    canEditPos,
    editingOrderId,
    hasUnsentItems,
    totalSentQty,
    totalUnsentQty,
    currentKdsStage,
    linkedActiveOnlineOrder,
    onlineKdsDoneForBill,
    language,
  ]);

  // Calculations (including active POS promotions / coupons)
  const subtotal = cart.reduce((s, i) => s + i.lineTotal, 0);
  const activePosPromos = useMemo(
    () => promotions.filter((p) => isPromotionActiveNow(p, activeBranchId, 'pos')),
    [promotions, activeBranchId]
  );
  const activePromoEval = useMemo(() => {
    if (cart.length === 0 || subtotal <= 0 || promoSelection === 'none') return null;
    if (promoSelection === 'auto') {
      return findBestAutoPromotion(promotions, cart, products, subtotal, activeBranchId, 'pos');
    }
    const chosen = promotions.find((p) => p.id === promoSelection);
    if (!chosen) return null;
    return evaluatePromotion(chosen, cart, products, subtotal, activeBranchId, 'pos');
  }, [cart, subtotal, promoSelection, promotions, products, activeBranchId]);

  const savedOnlinePromoAmt =
    activeOrder?.source === 'online' && !activePromoEval?.eligible && (activeOrder.promoDiscountAmount || 0) > 0
      ? activeOrder.promoDiscountAmount || 0
      : 0;
  const promoDiscountAmount = activePromoEval?.eligible
    ? activePromoEval.discountAmount
    : savedOnlinePromoAmt;
  const effectivePromoId = activePromoEval?.eligible ? activePromoEval.promo.id : activeOrder?.promoId;
  const effectivePromoCode = activePromoEval?.eligible ? activePromoEval.promo.code : activeOrder?.promoCode;
  const effectivePromoName = activePromoEval?.eligible
    ? language === 'lo'
      ? activePromoEval.promo.nameLo
      : activePromoEval.promo.name
    : activeOrder?.promoName;

  const memberDiscountPct =
    selectedMember && loyalty.enabled ? loyalty.tiers[selectedMember.tier]?.discountPct || 0 : 0;
  const memberDiscountAmount = Math.round(subtotal * (memberDiscountPct / 100));
  const maxRedeemablePoints = selectedMember
    ? Math.min(
        selectedMember.points,
        Math.floor(
          Math.max(0, subtotal - memberDiscountAmount - promoDiscountAmount) /
            Math.max(1, loyalty.pointValueBase)
        )
      )
    : 0;
  const safePointsRedeemed = selectedMember ? Math.min(pointsToRedeem, maxRedeemablePoints) : 0;
  const pointsDiscountAmount = safePointsRedeemed * loyalty.pointValueBase;
  const preTaxDiscount = Math.min(
    subtotal,
    memberDiscountAmount + promoDiscountAmount + pointsDiscountAmount
  );
  const afterPreTaxDiscount = Math.max(0, subtotal - preTaxDiscount);
  const serviceAmt = Math.round(afterPreTaxDiscount * ((settings?.serviceChargeRate || 0) / 100));
  const taxAmt = Math.round((afterPreTaxDiscount + serviceAmt) * ((settings?.taxRate || 0) / 100));
  const totalBeforeExtraDiscount = Math.max(0, afterPreTaxDiscount + serviceAmt + taxAmt);
  const appliedManualDiscount = Math.min(totalBeforeExtraDiscount, Math.max(0, manualDiscount));
  const netTotal = Math.max(0, totalBeforeExtraDiscount - appliedManualDiscount);
  const previewEarnPoints = selectedMember
    ? calculatePointsEarned(netTotal, selectedMember.tier, loyalty)
    : 0;

  const runWithPinCheck = (kind: 'void' | 'discount' | 'credit', label: string, fn: () => void) => {
    const cfg = settings?.managerPinConfig;
    if (!cfg?.enabled || !cfg.pinHash) {
      fn();
      return;
    }
    const baseForPct = totalBeforeExtraDiscount > 0 ? totalBeforeExtraDiscount : subtotal;
    const need =
      (kind === 'void' && cfg.requireForVoid) ||
      (kind === 'credit' && cfg.requireForCredit) ||
      (kind === 'discount' &&
        cfg.requireForDiscount &&
        baseForPct > 0 &&
        (appliedManualDiscount / baseForPct) * 100 >= (cfg.discountThresholdPct ?? 10));
    if (need) {
      setPinPrompt({ label, action: fn });
    } else {
      fn();
    }
  };

  const handleApplyCouponCode = () => {
    const clean = couponCodeInput.trim().toUpperCase().replace(/\s+/g, '');
    if (!clean) {
      setPromoSelection('auto');
      setCouponError(null);
      return;
    }
    const found = promotions.find((p) => (p.code || '').trim().toUpperCase() === clean);
    if (!found) {
      setCouponError(tr(language, 'ບໍ່ພົບລະຫັດຄູປອງນີ້', 'Coupon not found'));
      return;
    }
    const res = evaluatePromotion(found, cart, products, subtotal, activeBranchId, 'pos');
    if (!res.eligible) {
      setCouponError(
        language === 'lo'
          ? res.reasonLo || 'ຍັງບໍ່ເຂົ້າເງື່ອນໄຂ'
          : res.reasonEn || 'Not eligible'
      );
      return;
    }
    setPromoSelection(found.id);
    setCouponError(null);
    showToast(
      tr(
        language,
        `ໃຊ້ຄູປອງ ${clean} ຫຼຸດ ${formatDisp(res.discountAmount)}`,
        `Applied ${clean} (-${formatDisp(res.discountAmount)})`
      )
    );
  };

  const ticketOpenedMs = useMemo(() => {
    if (activeOrder) {
      return (
        activeOrder.openedAtMs ||
        activeTable?.occupiedAtMs ||
        timestampToMs(activeOrder.createdAt)
      );
    }
    if (orderType === 'dine_in' && activeTable?.occupiedAtMs) {
      return activeTable.occupiedAtMs;
    }
    return 0;
  }, [activeOrder, activeTable, orderType]);

  const ticketElapsedMins =
    ticketOpenedMs > 0 ? Math.max(0, Math.floor((nowMs - ticketOpenedMs) / 60000)) : 0;

  const resetBill = (nextMode?: 'dine_in' | 'takeaway' | 'delivery') => {
    setSelectedReservationId(null);
    setEditingOrderId(undefined);
    setCart([]);
    setManualDiscount(0);
    setBillNote('');
    setPromoSelection('auto');
    setCouponCodeInput('');
    setCouponError(null);
    setSelectedMember(null);
    setJustCreatedMemberId(null);
    setInlineEnrollOpen(false);
    setInlineEnrollName('');
    setInlineEnrollPhone('');
    setPointsToRedeem(0);
    setSelectedTableId('');
    setCustomerName('');
    setCustomerPhone('');
    guestDirtyOrderRef.current = null;
    setGuestCount(1);
    if (nextMode) {
      setOrderType(nextMode);
    } else if (billTab === 'takeaway' || billTab === 'delivery' || billTab === 'dine_in') {
      setOrderType(billTab);
    } else {
      setOrderType('dine_in');
    }
  };

  const resetPosToDineInHome = () => {
    setPayError(null);
    setPayModalOpen(false);
    setFocusedBillOverlay(false);
    setMobileBillOpen(false);
    setBillTab('dine_in');
    setInspectedDineInTableId(null);
    setBillCollapsed(true);
    resetBill('dine_in');
  };

  const prevEnterSignalRef = useRef(posEnterSignal);
  useEffect(() => {
    if (posEnterSignal !== undefined && posEnterSignal !== prevEnterSignalRef.current) {
      prevEnterSignalRef.current = posEnterSignal;
      if (!preselectedTableId && !preselectedOrderId) {
        resetPosToDineInHome();
      }
    }
  }, [posEnterSignal, preselectedTableId, preselectedOrderId]);

  const handleStartNewOrder = () => {
    const nextBillTab: BillTab =
      billTab === 'takeaway' || billTab === 'delivery' || billTab === 'dine_in'
        ? billTab
        : 'dine_in';
    const targetMode: 'dine_in' | 'takeaway' | 'delivery' =
      nextBillTab === 'takeaway'
        ? 'takeaway'
        : nextBillTab === 'delivery'
        ? 'delivery'
        : 'dine_in';
    const keepPickedTable =
      targetMode === 'dine_in' &&
      billTab === 'dine_in' &&
      Boolean(selectedTableId) &&
      !editingOrderId &&
      cart.length === 0;
    const preservedTableId = keepPickedTable ? selectedTableId : '';
    if (billTab !== nextBillTab) {
      setBillTab(nextBillTab);
    }
    resetBill(targetMode);
    if (preservedTableId) {
      setSelectedTableId(preservedTableId);
      setInspectedDineInTableId(preservedTableId);
    } else if (nextBillTab === 'dine_in') {
      setInspectedDineInTableId(null);
    }
    focusBillPanel(true);
  };

  const handleBillTabClick = (next: BillTab) => {
    setBillTab(next);
    if (next === 'dine_in') {
      setInspectedDineInTableId(null);
    }
    const targetMode: 'dine_in' | 'takeaway' | 'delivery' =
      next === 'takeaway' ? 'takeaway' : next === 'delivery' ? 'delivery' : 'dine_in';
    // If working on a fresh unsaved draft cart, keep items and just switch mode
    if (!editingOrderId && cart.length > 0 && next !== 'online_booking' && next !== 'credit') {
      if (next !== 'all') {
        setOrderType(targetMode);
        if (targetMode !== 'dine_in') setSelectedTableId('');
      }
      return;
    }
    if (next === 'credit') return;
    // Clear when switching away from an existing saved bill so items never enter the wrong bill
    resetBill(targetMode);
  };

  const handleTopTableSelect = async (tableId: string) => {
    if (!tableId) {
      if (!editingOrderId || !activeOrder?.tableId) {
        setSelectedTableId('');
        setInspectedDineInTableId(null);
      }
      return;
    }
    setOrderType('dine_in');
    setSelectedTableId(tableId);
    setInspectedDineInTableId(tableId);
    setBillCollapsed(false);
    const tbl = branchTables.find((t) => t.id === tableId);
    const matchedRes =
      tbl?.status === 'reserved'
        ? activeReservations.find((r) => r.tableId === tableId)
        : activeReservations.find((r) => r.tableId === tableId && r.date === todayStr);

    // If an open bill currently has NO table assigned and the picked table has no reservation,
    // attach this table directly to the current bill instead of wiping the cart!
    if (editingOrderId && !activeOrder?.tableId && !matchedRes && tbl) {
      if (!canEditPos) {
        showToast(
          tr(
            language,
            'ບັນຊີນີ້ບໍ່ມີສິດແກ້ໄຂບິນ — ບໍ່ສາມາດກຳນົດໂຕະໄດ້',
            'No permission to edit orders'
          )
        );
        setSelectedTableId('');
        return;
      }
      const nextGuests = Math.max(guestCount, 1);
      setBusy(true);
      try {
        await savePosOrder({
          existingOrderId: editingOrderId,
          branchId: activeOrder?.branchId || activeBranchId,
          orderType: 'dine_in',
          tableId,
          tableName: getTableLabel(tbl),
          guestCount: nextGuests,
          member: selectedMember,
          customerName: customerName.trim() || selectedMember?.name || undefined,
          customerPhone: customerPhone.trim() || selectedMember?.phone || undefined,
          items: cart,
          discountAmount: appliedManualDiscount,
          memberDiscountAmount,
          pointsRedeemed: safePointsRedeemed,
          pointsDiscountAmount,
          sendToKitchen: false,
        });
        showToast(
          tr(
            language,
            `ກຳນົດໂຕະ ${getTableLabel(tbl)} ໃສ່ບິນແລ້ວ`,
            `Assigned ${getTableLabel(tbl)} to bill`
          )
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    if (editingOrderId) {
      setEditingOrderId(matchedRes?.linkedOrderId);
      setCart(
        (matchedRes?.preOrderItems || []).map((i) => ({
          ...i,
          sentToKds: Boolean(i.sentToKds),
          sentQty: i.sentQty ?? (i.sentToKds ? i.qty : 0),
        }))
      );
      setManualDiscount(0);
      setSelectedMember(null);
      setJustCreatedMemberId(null);
      setInlineEnrollOpen(false);
      setPointsToRedeem(0);
      setCustomerName(matchedRes?.guestName || '');
      setCustomerPhone(matchedRes?.guestPhone || '');
      guestDirtyOrderRef.current = null;
      setGuestCount(matchedRes?.guests || 1);
    } else if (matchedRes) {
      if (!customerName.trim()) setCustomerName(matchedRes.guestName);
      if (!customerPhone.trim()) setCustomerPhone(matchedRes.guestPhone);
      guestDirtyOrderRef.current = null;
      setGuestCount(matchedRes.guests || 1);
      if (cart.length === 0 && matchedRes.preOrderItems?.length) {
        setCart(
          matchedRes.preOrderItems.map((i) => ({
            ...i,
            sentToKds: Boolean(i.sentToKds),
            sentQty: i.sentQty ?? (i.sentToKds ? i.qty : 0),
          }))
        );
        if (matchedRes.linkedOrderId) setEditingOrderId(matchedRes.linkedOrderId);
      }
    } else if (!editingOrderId) {
      guestDirtyOrderRef.current = null;
      setGuestCount(1);
    }
  };

  const showTopTablePicker = billTab === 'dine_in';

  const handleSendToKitchen = async () => {
    if (cart.length === 0 || !hasUnsentItems) return;
    if (!canSendCurrentOrder) {
      showToast(
        tr(
          language,
          editingOrderId
            ? 'ບັນຊີນີ້ບໍ່ມີສິດແກ້ໄຂ/ສົ່ງເພີ່ມບິນ — ກະລຸນາໃຫ້ເຈົ້າຂອງຮ້ານເປີດສິດ POS'
            : 'ບັນຊີນີ້ບໍ່ມີສິດສ້າງບິນໃໝ່ — ກະລຸນາໃຫ້ເຈົ້າຂອງຮ້ານເປີດສິດ "ເພີ່ມ" ໃນ POS',
          editingOrderId
            ? 'No permission to edit this order'
            : 'No permission to create new POS orders'
        )
      );
      return;
    }
    setBusy(true);
    try {
      const tbl = selectedTableId ? branchTables.find((t) => t.id === selectedTableId) : undefined;
      const savedId = await savePosOrder({
        existingOrderId: editingOrderId,
        branchId: activeOrder?.branchId || activeBranchId,
        orderType,
        tableId: orderType === 'dine_in' && selectedTableId ? selectedTableId : undefined,
        tableName: orderType === 'dine_in' && tbl ? getTableLabel(tbl) : undefined,
        guestCount,
        member: selectedMember,
        customerName: customerName.trim() || selectedMember?.name || undefined,
        customerPhone: customerPhone.trim() || selectedMember?.phone || undefined,
        items: cart,
        discountAmount: appliedManualDiscount,
        memberDiscountAmount,
        promoId: effectivePromoId,
        promoName: effectivePromoName,
        promoCode: effectivePromoCode,
        promoDiscountAmount,
        pointsRedeemed: safePointsRedeemed,
        pointsDiscountAmount,
        note: billNote.trim(),
        isHeld: false,
        sendToKitchen: true,
      });
      setEditingOrderId(savedId);
      setCart((prev) => prev.map((i) => ({ ...i, sentToKds: true, sentQty: i.qty })));

      // Sending a reservation bill to Kitchen/Bar automatically marks the reservation as "seated"
      const matchedActiveRes = activeReservations.find(
        (r) =>
          (selectedReservationId && r.id === selectedReservationId) ||
          (r.linkedOrderId && (r.linkedOrderId === savedId || r.linkedOrderId === editingOrderId))
      );
      let didAutoSeat = false;
      if (matchedActiveRes) {
        try {
          await updateReservationStatus(matchedActiveRes.id, 'seated', savedId);
          setSelectedReservationId(null);
          didAutoSeat = true;
        } catch (seatErr) {
          console.warn('[POS] Auto-seat reservation after KDS send failed:', seatErr);
        }
      }

      showToast(
        didAutoSeat && matchedActiveRes
          ? tr(
              language,
              `ສົ່ງເຂົ້າຄົວ/ບາ & ເຂົ້າໂຕະ ${matchedActiveRes.tableCode} ແລ້ວ!`,
              `Sent to KDS & seated ${matchedActiveRes.tableCode}!`
            )
          : editingOrderId && totalSentQty > 0
          ? tr(language, `ສົ່ງເພີ່ມ +${totalUnsentQty} ລາຍການເຂົ້າຄົວ/ບາແລ້ວ!`, `Sent +${totalUnsentQty} extra item(s) to KDS!`)
          : tr(language, 'ສົ່ງເຂົ້າຈໍຄົວ & ບາແລ້ວ!', 'Sent to Kitchen & Bar KDS!')
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('ORDER_ALREADY_CLOSED')) {
        resetBill();
        showToast(tr(language, 'ບິນນີ້ຖືກຊຳລະ ຫຼື ຍົກເລີກໄປແລ້ວ', 'This bill was already completed or cancelled.'));
      } else {
        showToast(
          tr(
            language,
            'ບໍ່ສາມາດສົ່ງອໍເດີ້ເຂົ້າຄົວໄດ້ — ກະລຸນາກວດສິດ POS ຫຼື ລອງໃໝ່',
            'Could not send order to KDS — please check POS permissions or try again.'
          )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleHoldOrder = async () => {
    if (cart.length === 0 || !canSendCurrentOrder) return;
    setBusy(true);
    try {
      const tbl = selectedTableId ? branchTables.find((t) => t.id === selectedTableId) : undefined;
      await savePosOrder({
        existingOrderId: editingOrderId,
        branchId: activeOrder?.branchId || activeBranchId,
        orderType,
        tableId: orderType === 'dine_in' && selectedTableId ? selectedTableId : undefined,
        tableName: orderType === 'dine_in' && tbl ? getTableLabel(tbl) : undefined,
        guestCount,
        member: selectedMember,
        customerName: customerName.trim() || selectedMember?.name || undefined,
        customerPhone: customerPhone.trim() || selectedMember?.phone || undefined,
        items: cart,
        discountAmount: appliedManualDiscount,
        memberDiscountAmount,
        promoId: effectivePromoId,
        promoName: effectivePromoName,
        promoCode: effectivePromoCode,
        promoDiscountAmount,
        pointsRedeemed: safePointsRedeemed,
        pointsDiscountAmount,
        note: billNote.trim(),
        isHeld: true,
        sendToKitchen: false,
      });
      setFocusedBillOverlay(false);
      setMobileBillOpen(false);
      resetBill();
      showToast(
        tr(
          language,
          'ພັກອໍເດີ້ໄວ້ແລ້ວ! ສາມາດກົດເປີດຄືນຈາກແຖບບິນຄ້າງໄດ້ທຸກເວລາ',
          'Order parked! Resume anytime from the open bills bar.'
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('ORDER_ALREADY_CLOSED')) {
        resetBill();
        showToast(tr(language, 'ບິນນີ້ຖືກຊຳລະ ຫຼື ຍົກເລີກໄປແລ້ວ', 'This bill was already completed or cancelled.'));
      } else {
        showToast(
          tr(
            language,
            'ບໍ່ສາມາດພັກອໍເດີ້ໄດ້ — ກະລຸນາກວດສິດ POS ຫຼື ລອງໃໝ່',
            'Could not hold order — please check POS permissions or try again.'
          )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const proceedOpenPaymentModal = async (opts?: {
    initialCredit?: boolean;
    initialExtraOrderIds?: string[];
    allowCreditDraft?: boolean;
  }) => {
    const startAsCredit = Boolean(opts?.initialCredit);
    if (startAsCredit && isOnlineAlreadyPaid) {
      showToast(
        tr(
          language,
          'ອໍເດີ້ອອນລາຍນີ້ຢືນຢັນຮັບເງິນແລ້ວ — ໃຊ້ປຸ່ມ "ຮັບຊຳລະເງິນ" ເພື່ອອອກບິນ',
          'This online order is already paid — use "Collect Payment" to close the bill.'
        )
      );
      return;
    }
    const allowDraft = Boolean(opts?.allowCreditDraft && startAsCredit && !isOnlineAlreadyPaid);
    if (!allowDraft && (!canCheckout || !editingOrderId)) return;
    if (allowDraft && (cart.length === 0 || !canSendCurrentOrder)) return;
    if (isActiveOrderClosed) {
      resetBill();
      showToast(
        tr(
          language,
          'ບິນນີ້ຖືກຊຳລະ ຫຼື ຍົກເລີກໄປແລ້ວ (ຣີເຊັດໜ້າບິນໃຫ້ແລ້ວ)',
          'This bill is already completed or cancelled (cleared bill panel).'
        )
      );
      return;
    }

    const preferredMethod = linkedActiveOnlineOrder?.paymentMethod || 'cash';
    const matchedAcc =
      branchAccounts.find((a) =>
        preferredMethod === 'cash' ? a.type === 'cash_drawer' : a.type === preferredMethod
      ) ||
      branchAccounts.find((a) => a.type === 'cash_drawer') ||
      branchAccounts[0];

    // For Credit draft flow, open the modal immediately without prematurely saving to Firestore.
    // Saving runs atomically inside executePaymentSubmit when the user confirms.
    if (allowDraft) {
      setPayOrderId(editingOrderId || '');
      setPayCurrency(baseCurrency);
      setPayAccountId(matchedAcc?.id || '');
      setPayMethod(preferredMethod);
      setCashTendered(netTotal);
      setPayRef(linkedActiveOnlineOrder?.paymentReference || '');
      setPayIsCredit(true);
      setCreditDeposit(0);
      setCreditDueDate('');
      setCreditNote(billNote.trim());
      setExtraOrderIdsToPay([]);
      setPayError(null);
      setPayModalOpen(true);
      return;
    }

    setBusy(true);
    try {
      const tbl = selectedTableId ? branchTables.find((t) => t.id === selectedTableId) : undefined;
      const orderId = await savePosOrder({
        existingOrderId: editingOrderId,
        branchId: activeOrder?.branchId || activeBranchId,
        orderType,
        tableId: orderType === 'dine_in' && selectedTableId ? selectedTableId : undefined,
        tableName: orderType === 'dine_in' && tbl ? getTableLabel(tbl) : undefined,
        guestCount,
        member: selectedMember,
        customerName: customerName.trim() || selectedMember?.name || undefined,
        customerPhone: customerPhone.trim() || selectedMember?.phone || undefined,
        items: cart,
        discountAmount: appliedManualDiscount,
        memberDiscountAmount,
        promoId: effectivePromoId,
        promoName: effectivePromoName,
        promoCode: effectivePromoCode,
        promoDiscountAmount,
        pointsRedeemed: safePointsRedeemed,
        pointsDiscountAmount,
        note: billNote.trim(),
        sendToKitchen: false,
        skipTableSync: true,
      });
      setEditingOrderId(orderId);
      setPayOrderId(orderId);
      setPayCurrency(baseCurrency);
      setPayAccountId(matchedAcc?.id || '');
      setPayMethod(preferredMethod);
      const preselectedExtra = startAsCredit
        ? []
        : (opts?.initialExtraOrderIds || []).filter((id) => id && id !== orderId);
      const extraSum = preselectedExtra.reduce((sum, id) => {
        const found = dineInOpenOrders.find((o) => o.id === id);
        return sum + (found ? Math.max(0, found.dueAmount) : 0);
      }, 0);
      setCashTendered(netTotal + extraSum);
      setPayRef(linkedActiveOnlineOrder?.paymentReference || '');
      setPayIsCredit(startAsCredit);
      setCreditDeposit(0);
      setCreditDueDate('');
      setCreditNote(billNote.trim());
      setExtraOrderIdsToPay(preselectedExtra);
      setPayError(null);
      setPayModalOpen(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('ORDER_ALREADY_CLOSED')) {
        resetBill();
        showToast(
          tr(
            language,
            'ບິນນີ້ຖືກຊຳລະ ຫຼື ຍົກເລີກໄປແລ້ວ',
            'This bill was already completed or cancelled.'
          )
        );
      } else {
        showToast(
          tr(
            language,
            'ບໍ່ສາມາດບັນທຶກບິນກ່ອນຊຳລະໄດ້ — ກະລຸນາກວດສິດ POS ຫຼື ສາຂາຂອງບັນຊີນີ້',
            'Unable to save bill before payment — please check POS or branch permissions.'
          )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const openPaymentModal = (opts?: {
    initialCredit?: boolean;
    initialExtraOrderIds?: string[];
    allowCreditDraft?: boolean;
  }) => {
    if (opts?.initialCredit && isOnlineAlreadyPaid) {
      showToast(
        tr(
          language,
          'ອໍເດີ້ອອນລາຍນີ້ຢືນຢັນຮັບເງິນແລ້ວ — ໃຊ້ປຸ່ມ "ຮັບຊຳລະເງິນ" ເພື່ອອອກບິນ',
          'This online order is already paid — use "Collect Payment" to close the bill.'
        )
      );
      return;
    }
    const allowDraft = Boolean(
      opts?.allowCreditDraft && opts?.initialCredit && !isOnlineAlreadyPaid
    );
    if (!allowDraft && (!canCheckout || !editingOrderId)) return;
    if (allowDraft && (cart.length === 0 || !canSendCurrentOrder)) return;
    const baseForPct = totalBeforeExtraDiscount > 0 ? totalBeforeExtraDiscount : subtotal;
    const discPct = baseForPct > 0 ? Math.round((appliedManualDiscount / baseForPct) * 100) : 0;
    runWithPinCheck(
      'discount',
      tr(language, `ຢືນຢັນສ່ວນຫຼຸດ ${discPct}% (${formatDisp(appliedManualDiscount)})`, `Approve ${discPct}% discount`),
      () => void proceedOpenPaymentModal(opts)
    );
  };

  const otherOpenDineInOrders = useMemo(
    () =>
      dineInOpenOrders.filter(
        (o) => o.id !== (payOrderId || editingOrderId) && o.dueAmount > 0
      ),
    [dineInOpenOrders, payOrderId, editingOrderId]
  );

  const extraTablesDueBase = useMemo(
    () =>
      payIsCredit
        ? 0
        : extraOrderIdsToPay.reduce((sum, id) => {
            const o = otherOpenDineInOrders.find((x) => x.id === id);
            return sum + (o ? Math.max(0, o.dueAmount) : 0);
          }, 0),
    [payIsCredit, extraOrderIdsToPay, otherOpenDineInOrders]
  );

  const combinedNetDueBase = Math.max(0, netTotal + extraTablesDueBase);

  const executePaymentSubmit = async () => {
    setPayError(null);
    if (!payOrderId && !(payIsCredit && cart.length > 0)) return;

    if (payIsCredit && !selectedMember && !customerName.trim() && !customerPhone.trim()) {
      const msg = tr(
        language,
        'ກະລຸນາລະບຸຊື່ ຫຼື ເບີໂທລູກຄ້າກ່ອນບັນທຶກບິນຕິດໜີ້',
        'Please enter customer name or phone for a credit bill'
      );
      setPayError(msg);
      showToast(msg);
      return;
    }

    const amountInPayCurrency = payIsCredit
      ? Math.max(0, creditDeposit)
      : convertFromBase(combinedNetDueBase, payCurrency, rates, baseCurrency);

    const acc =
      branchAccounts.find((a) => a.id === payAccountId) ||
      branchAccounts.find((a) => (payMethod === 'cash' ? a.type === 'cash_drawer' : a.type === payMethod)) ||
      branchAccounts[0];

    if (amountInPayCurrency > 0 && !acc) {
      const msg = tr(
        language,
        'ຍັງບໍ່ມີບັນຊີຮັບເງິນໃນສາຂານີ້ — ກະລຸນາສ້າງບັນຊີໃນໜ້າ "ການເງິນ" ກ່ອນຮັບເງິນ',
        'No receiving account configured for this branch — please add one in Finance first.'
      );
      setPayError(msg);
      showToast(msg);
      return;
    }

    const chosenExtraIds = payIsCredit ? [] : extraOrderIdsToPay;
    const paidForLabels = chosenExtraIds
      .map((id) => {
        const eo = otherOpenDineInOrders.find((x) => x.id === id);
        return eo ? eo.tableName || eo.orderNumber : '';
      })
      .filter(Boolean)
      .join(', ');

    setBusy(true);
    try {
      let resolvedOrderId = payOrderId || editingOrderId || '';
      let shouldForceRefresh = false;

      if (payIsCredit || !resolvedOrderId) {
        const tbl = selectedTableId ? branchTables.find((t) => t.id === selectedTableId) : undefined;
        resolvedOrderId = await savePosOrder({
          existingOrderId: resolvedOrderId || undefined,
          branchId: activeOrder?.branchId || activeBranchId,
          orderType,
          tableId: orderType === 'dine_in' && selectedTableId ? selectedTableId : undefined,
          tableName: orderType === 'dine_in' && tbl ? getTableLabel(tbl) : undefined,
          guestCount,
          member: selectedMember,
          customerName: customerName.trim() || selectedMember?.name || undefined,
          customerPhone: customerPhone.trim() || selectedMember?.phone || undefined,
          items: cart,
          discountAmount: appliedManualDiscount,
          memberDiscountAmount,
          promoId: effectivePromoId,
          promoName: effectivePromoName,
          promoCode: effectivePromoCode,
          promoDiscountAmount,
          pointsRedeemed: safePointsRedeemed,
          pointsDiscountAmount,
          note: (payIsCredit ? creditNote.trim() : '') || billNote.trim(),
          sendToKitchen: false,
          skipTableSync: true,
        });
        setEditingOrderId(resolvedOrderId);
        setPayOrderId(resolvedOrderId);
        shouldForceRefresh = true;
      }

      await completeOrderPayment({
        orderId: resolvedOrderId,
        accountId: acc?.id || '',
        method: payMethod,
        currency: payCurrency,
        amountPaid: amountInPayCurrency,
        cashTendered:
          payMethod === 'cash' && amountInPayCurrency > 0
            ? Math.max(amountInPayCurrency, payIsCredit ? amountInPayCurrency : cashTendered)
            : undefined,
        reference: payRef.trim() || undefined,
        member: selectedMember,
        customerName: selectedMember?.name || customerName.trim() || undefined,
        customerPhone: selectedMember?.phone || customerPhone.trim() || undefined,
        pointsRedeemed: safePointsRedeemed,
        pointsDiscountAmount,
        memberDiscountAmount,
        promoId: effectivePromoId,
        promoName: effectivePromoName,
        promoCode: effectivePromoCode,
        promoDiscountAmount,
        isCredit: payIsCredit,
        creditDueDate: payIsCredit ? creditDueDate || undefined : undefined,
        creditNote: payIsCredit ? creditNote.trim() || undefined : undefined,
        extraOrderIdsToPay: chosenExtraIds.length > 0 ? chosenExtraIds : undefined,
        forceRefresh: shouldForceRefresh,
      });
      const completed = orders.find((o) => o.id === resolvedOrderId);
      const tblForPreview = selectedTableId
        ? branchTables.find((t) => t.id === selectedTableId)
        : undefined;
      const depositBase = payIsCredit
        ? Math.round(
            amountInPayCurrency *
              ((rates[payCurrency] || 1) / (rates[baseCurrency] || 1))
          )
        : netTotal;
      const previewDue = payIsCredit ? Math.max(0, netTotal - depositBase) : 0;
      const previewPayStatus: Order['paymentStatus'] =
        previewDue <= 1 ? 'paid' : depositBase > 0 ? 'partial' : 'credit';
      const hadDineInTable = Boolean(
        orderType === 'dine_in' && (selectedTableId || completed?.tableId)
      );
      setReceiptOrder({
        ...(completed || {
          id: resolvedOrderId,
          orderNumber: activeOrder?.orderNumber || resolvedOrderId.slice(0, 10),
          branchId: activeOrder?.branchId || activeBranchId,
          source: 'pos' as const,
          orderType,
          tableId: orderType === 'dine_in' ? selectedTableId || undefined : undefined,
          tableName:
            orderType === 'dine_in' && tblForPreview ? getTableLabel(tblForPreview) : undefined,
          guestCount,
          items: cart,
          currency: baseCurrency,
          exchangeRatesSnapshot: rates,
          subtotal,
          discountAmount: appliedManualDiscount,
          serviceChargeAmount: serviceAmt,
          taxAmount: taxAmt,
          cogsCost: 0,
          createdByUid: userProfile?.uid || '',
        }),
        discountAmount: appliedManualDiscount,
        serviceChargeAmount: serviceAmt,
        taxAmount: taxAmt,
        status: 'completed',
        paymentStatus: previewPayStatus,
        netTotal,
        paidAmount: payIsCredit ? depositBase : netTotal,
        dueAmount: previewDue,
        isCredit: payIsCredit,
        creditDueDate: payIsCredit ? creditDueDate || undefined : undefined,
        creditNote: payIsCredit ? creditNote.trim() || undefined : undefined,
        note: (payIsCredit ? creditNote.trim() : '') || billNote.trim() || completed?.note,
        promoId: effectivePromoId,
        promoName: effectivePromoName,
        promoCode: effectivePromoCode,
        promoDiscountAmount,
        paidForTableNames: paidForLabels || undefined,
        pointsEarned: previewDue <= 1 ? previewEarnPoints : 0,
        pointsRedeemed: safePointsRedeemed,
        pointsDiscountAmount,
        memberDiscountAmount,
        memberId: selectedMember?.id,
        memberName: selectedMember?.name,
        memberTier: selectedMember?.tier,
        customerName: selectedMember?.name || customerName.trim() || completed?.customerName,
        customerPhone: selectedMember?.phone || customerPhone.trim() || completed?.customerPhone,
      });
      const paidDispPayload: CustomerDisplayState = {
        branchId: activeOrder?.branchId || activeBranchId,
        stage: 'paid',
        orderNumber: activeOrder?.orderNumber || resolvedOrderId.slice(0, 10),
        orderType,
        tableLabel:
          orderType === 'dine_in' && tblForPreview ? getTableLabel(tblForPreview) : undefined,
        guestCount,
        memberName: selectedMember?.name || customerName.trim() || undefined,
        memberTier: selectedMember?.tier,
        items: cart,
        currency: baseCurrency,
        displayCurrency,
        subtotal,
        manualDiscount: appliedManualDiscount,
        memberDiscount: memberDiscountAmount,
        promoDiscount: promoDiscountAmount,
        promoName: effectivePromoName,
        pointsRedeemed: safePointsRedeemed,
        pointsDiscount: pointsDiscountAmount,
        serviceAmt,
        taxAmt,
        netTotal,
        extraTablesDueBase: payIsCredit ? 0 : extraTablesDueBase,
        combinedNetDueBase: payIsCredit ? netTotal : combinedNetDueBase,
        payMethod,
        payCurrency,
        dueInPayCurrency: amountInPayCurrency,
        cashTendered:
          payMethod === 'cash'
            ? Math.max(amountInPayCurrency, payIsCredit ? amountInPayCurrency : cashTendered)
            : undefined,
        changeAmt:
          payMethod === 'cash' && !payIsCredit
            ? Math.max(0, cashTendered - amountInPayCurrency)
            : 0,
        payIsCredit,
        creditDeposit: payIsCredit ? creditDeposit : undefined,
        payAccountName: acc ? (language === 'lo' ? acc.nameLo : acc.name) : undefined,
        paidAmountBase: payIsCredit ? depositBase : combinedNetDueBase,
        pointsEarned: previewDue <= 1 ? previewEarnPoints : 0,
        updatedAtMs: Date.now(),
      };
      paidBannerHoldUntilRef.current = Date.now() + 6500;
      hadActiveDisplayRef.current = true;
      publishCustomerDisplayState(paidDispPayload);
      resetPosToDineInHome();
      showToast(
        payIsCredit
          ? tr(
              language,
              hadDineInTable
                ? 'ບັນທຶກບິນຕິດໜີ້ແລ້ວ! ໂຕະປ່ຽນເປັນ "ກຳລັງອະນາໄມ" · ຮັບຊຳລະໄດ້ທີ່ແຖບ "ບິນຕິດໜີ້" ຫຼື ການເງິນ'
                : 'ບັນທຶກບິນຕິດໜີ້ແລ້ວ! ຮັບຊຳລະ/ຫັກລົບໄດ້ທີ່ແຖບ "ບິນຕິດໜີ້" ຫຼື ການເງິນ → ໜີ້ຄ້າງຊຳລະ',
              hadDineInTable
                ? 'Credit bill saved & table moved to Cleaning! Settle anytime in the Credit tab or Finance.'
                : 'Credit bill recorded! Track repayments in Credit tab or Finance → Credit Ledger.'
            )
          : tr(
              language,
              chosenExtraIds.length > 0
                ? `ຊຳລະລວມ ${chosenExtraIds.length + 1} ໂຕະສຳເລັດ! ໂຕະທັງໝົດປ່ຽນເປັນ "ກຳລັງອະນາໄມ" ແລ້ວ`
                : 'ຊຳລະເງິນ & ອອກບິນສຳເລັດແລ້ວ! ຫັກສະຕ໋ອກຕາມສູດອັດຕະໂນມັດແລ້ວ',
              chosenExtraIds.length > 0
                ? `Combined payment for ${chosenExtraIds.length + 1} tables completed!`
                : 'Payment completed & recipe stock auto-deducted!'
            )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('ORDER_ALREADY_CLOSED')) {
        resetPosToDineInHome();
        showToast(
          tr(
            language,
            'ບິນນີ້ຖືກຊຳລະ ຫຼື ຍົກເລີກໄປແລ້ວ',
            'This bill was already completed or cancelled.'
          )
        );
      } else {
        const errText = payIsCredit
          ? tr(
              language,
              'ບໍ່ສາມາດບັນທຶກບິນຕິດໜີ້ໄດ້ — ກະລຸນາກວດສິດ POS / ສາຂາ ຫຼື ລອງໃໝ່ອີກຄັ້ງ',
              'Could not save credit bill — please check POS / branch permissions or try again.'
            )
          : tr(
              language,
              'ບໍ່ສາມາດບັນທຶກການຊຳລະໄດ້ — ກະລຸນາກວດສິດການໃຊ້ງານ ຫຼື ລອງໃໝ່ອີກຄັ້ງ',
              'Payment could not be completed — please check permissions or try again.'
            );
        setPayError(errText);
        showToast(errText);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (payIsCredit) {
      runWithPinCheck(
        'credit',
        tr(language, `ບັນທຶກບິນຕິດໜີ້ · ${formatDisp(netTotal)}`, `Approve credit bill · ${formatDisp(netTotal)}`),
        () => void executePaymentSubmit()
      );
      return;
    }
    await executePaymentSubmit();
  };

  const handleVoidCompletedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidPaidTarget) return;
    const target = voidPaidTarget;
    const reason = voidPaidReason.trim() || tr(language, 'ຍົກເລີກໂດຍຜູ້ຈັດການ', 'Voided by manager');
    const perform = async () => {
      setBusy(true);
      try {
        await voidCompletedOrder(target.id, reason);
        setVoidPaidTarget(null);
        setVoidPaidReason('');
        showToast(
          tr(
            language,
            `VOID ບິນ ${target.orderNumber} ແລ້ວ! ຄືນຍອດບັນຊີ, ຄະແນນ ແລະ ສະຕ໋ອກແລ້ວ`,
            `Voided ${target.orderNumber}! Reversed account, loyalty & stock.`
          )
        );
      } finally {
        setBusy(false);
      }
    };
    runWithPinCheck(
      'void',
      tr(language, `VOID ບິນ ${target.orderNumber}`, `VOID Bill ${target.orderNumber}`),
      () => void perform()
    );
  };

  const handleQuickCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await enrollNewMember(qmName, qmPhone, qmNote);
    if (ok) {
      setQmName('');
      setQmPhone('');
      setQmNote('');
      setQuickMemberOpen(false);
    }
  };

  const handleConfirmVoid = async () => {
    if (!editingOrderId || !canVoidPos) return;
    setBusy(true);
    try {
      await cancelOrder(editingOrderId, 'Cancelled at POS');
      setFocusedBillOverlay(false);
      setMobileBillOpen(false);
      resetBill();
      showToast(tr(language, 'ຍົກເລີກບິນແລ້ວ', 'Order voided'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancelOnline = async () => {
    if (!cancelOnlineTarget) return;
    setBusy(true);
    try {
      await updateOnlineOrderStatus(cancelOnlineTarget.id, 'cancelled');
      if (cancelOnlineTarget.linkedOrderId && editingOrderId === cancelOnlineTarget.linkedOrderId) {
        setFocusedBillOverlay(false);
        setMobileBillOpen(false);
        resetBill();
      }
      showToast(
        tr(
          language,
          `ຍົກເລີກອໍເດີ້ ${cancelOnlineTarget.orderNumber} ແລ້ວ`,
          `Cancelled ${cancelOnlineTarget.orderNumber}`
        )
      );
      setCancelOnlineTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancelRes = async () => {
    if (!cancelResTarget) return;
    setBusy(true);
    try {
      await updateReservationStatus(cancelResTarget.id, 'cancelled');
      if (
        selectedReservationId === cancelResTarget.id ||
        (cancelResTarget.linkedOrderId && editingOrderId === cancelResTarget.linkedOrderId)
      ) {
        resetBill();
      }
      showToast(
        tr(
          language,
          `ຍົກເລີກການຈອງ ${cancelResTarget.reservationNumber} ແລ້ວ`,
          `Cancelled booking ${cancelResTarget.reservationNumber}`
        )
      );
      setCancelResTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const dueInPayCurrency = convertFromBase(combinedNetDueBase, payCurrency, rates, baseCurrency);
  const changeAmt = payMethod === 'cash' ? Math.max(0, cashTendered - dueInPayCurrency) : 0;

  useEffect(() => {
    const branchIdTarget = receiptOrder?.branchId || activeOrder?.branchId || activeBranchId;
    if (!branchIdTarget) return;

    if (cart.length === 0 && !payModalOpen) {
      if (receiptOrder) {
        paidBannerHoldUntilRef.current = 0;
        hadActiveDisplayRef.current = true;
        initialIdleClearedRef.current = true;
        publishCustomerDisplayState({
          branchId: branchIdTarget,
          stage:
            receiptOrder.status === 'completed' && (receiptOrder.dueAmount || 0) <= 0
              ? 'paid'
              : 'ordering',
          orderNumber: receiptOrder.orderNumber,
          orderType: receiptOrder.orderType,
          tableLabel: receiptOrder.tableName,
          guestCount: receiptOrder.guestCount,
          memberName: receiptOrder.customerName || receiptOrder.memberName,
          items: receiptOrder.items || [],
          currency: receiptOrder.currency || baseCurrency,
          displayCurrency,
          subtotal: receiptOrder.subtotal || 0,
          manualDiscount: receiptOrder.discountAmount || 0,
          memberDiscount: receiptOrder.memberDiscountAmount || 0,
          promoDiscount: receiptOrder.promoDiscountAmount || 0,
          promoName: receiptOrder.promoName,
          pointsRedeemed: receiptOrder.pointsRedeemed,
          pointsDiscount: receiptOrder.pointsDiscountAmount || 0,
          serviceAmt: receiptOrder.serviceChargeAmount || 0,
          taxAmt: receiptOrder.taxAmount || 0,
          netTotal: receiptOrder.netTotal || 0,
          combinedNetDueBase:
            receiptOrder.dueAmount !== undefined ? receiptOrder.dueAmount : receiptOrder.netTotal,
          paidAmountBase: receiptOrder.paidAmount ?? receiptOrder.netTotal,
          pointsEarned: receiptOrder.pointsEarned,
          updatedAtMs: Date.now(),
        });
        return;
      }

      if (Date.now() < paidBannerHoldUntilRef.current) {
        const remaining = Math.max(150, paidBannerHoldUntilRef.current - Date.now());
        const t = window.setTimeout(() => {
          if (Date.now() >= paidBannerHoldUntilRef.current && hadActiveDisplayRef.current) {
            hadActiveDisplayRef.current = false;
            publishCustomerDisplayState({
              branchId: branchIdTarget,
              stage: 'idle',
              items: [],
              currency: baseCurrency,
              displayCurrency,
              subtotal: 0,
              manualDiscount: 0,
              memberDiscount: 0,
              promoDiscount: 0,
              pointsDiscount: 0,
              serviceAmt: 0,
              taxAmt: 0,
              netTotal: 0,
              updatedAtMs: Date.now(),
            });
          }
        }, remaining);
        return () => window.clearTimeout(t);
      }
      if (hadActiveDisplayRef.current || !initialIdleClearedRef.current) {
        hadActiveDisplayRef.current = false;
        initialIdleClearedRef.current = true;
        publishCustomerDisplayState({
          branchId: branchIdTarget,
          stage: 'idle',
          items: [],
          currency: baseCurrency,
          displayCurrency,
          subtotal: 0,
          manualDiscount: 0,
          memberDiscount: 0,
          promoDiscount: 0,
          pointsDiscount: 0,
          serviceAmt: 0,
          taxAmt: 0,
          netTotal: 0,
          updatedAtMs: Date.now(),
        });
      }
      return;
    }

    paidBannerHoldUntilRef.current = 0;
    hadActiveDisplayRef.current = true;
    initialIdleClearedRef.current = true;
    const payAcc = branchAccounts.find((a) => a.id === payAccountId);
    const tbl = selectedTableId ? branchTables.find((t) => t.id === selectedTableId) : undefined;
    publishCustomerDisplayState({
      branchId: branchIdTarget,
      stage: payModalOpen ? 'paying' : 'ordering',
      orderNumber: activeOrder?.orderNumber,
      orderType,
      tableLabel:
        orderType === 'dine_in' && tbl
          ? getTableLabel(tbl)
          : activeOrder?.tableName,
      guestCount,
      memberName: selectedMember?.name || customerName.trim() || undefined,
      memberTier: selectedMember?.tier,
      items: cart,
      currency: baseCurrency,
      displayCurrency,
      subtotal,
      manualDiscount: appliedManualDiscount,
      memberDiscount: memberDiscountAmount,
      promoDiscount: promoDiscountAmount,
      promoName: effectivePromoName,
      pointsRedeemed: safePointsRedeemed,
      pointsDiscount: pointsDiscountAmount,
      serviceAmt,
      taxAmt,
      netTotal,
      extraTablesDueBase: payModalOpen && !payIsCredit ? extraTablesDueBase : 0,
      combinedNetDueBase: payModalOpen && !payIsCredit ? combinedNetDueBase : netTotal,
      payMethod: payModalOpen ? payMethod : undefined,
      payCurrency: payModalOpen ? payCurrency : undefined,
      dueInPayCurrency: payModalOpen ? dueInPayCurrency : undefined,
      cashTendered: payModalOpen ? cashTendered : undefined,
      changeAmt: payModalOpen ? changeAmt : undefined,
      payIsCredit: payModalOpen ? payIsCredit : undefined,
      creditDeposit: payModalOpen && payIsCredit ? creditDeposit : undefined,
      payAccountName:
        payModalOpen && payAcc ? (language === 'lo' ? payAcc.nameLo : payAcc.name) : undefined,
      updatedAtMs: Date.now(),
    });
  }, [
    activeBranchId,
    activeOrder,
    receiptOrder,
    branchAccounts,
    branchTables,
    baseCurrency,
    displayCurrency,
    cart,
    payModalOpen,
    orderType,
    selectedTableId,
    guestCount,
    selectedMember,
    customerName,
    subtotal,
    manualDiscount,
    memberDiscountAmount,
    promoDiscountAmount,
    effectivePromoName,
    safePointsRedeemed,
    pointsDiscountAmount,
    serviceAmt,
    taxAmt,
    netTotal,
    extraTablesDueBase,
    combinedNetDueBase,
    payMethod,
    payCurrency,
    payAccountId,
    dueInPayCurrency,
    cashTendered,
    changeAmt,
    payIsCredit,
    creditDeposit,
    language,
  ]);

  useEffect(() => {
    if (autoLaunchAttemptedRef.current || typeof window === 'undefined') return;
    const cfg = getAutoLaunchDisplayConfig(activeBranchId);
    if (!cfg.enabled) return;
    autoLaunchAttemptedRef.current = true;

    let cancelled = false;
    void (async () => {
      const localStatus = await fetchLocalDisplayAutostartStatus();
      if (cancelled) return;
      if (localStatus.supported && localStatus.screen2Running) {
        return;
      }

      const { screens, hasSecondScreen } = await detectExtendedMonitors();
      if (cancelled || !hasSecondScreen) return;

      const baseOrigin = resolveLocalScreenBaseOrigin(settings, verifiedPublicOrigin);
      const url = `${baseOrigin}${buildExternalDisplayPath(
        cfg.preset,
        cfg.branchId || activeBranchId
      )}`;
      const res = await openExternalDisplayWindow({
        url,
        windowName: `lody_screen_${cfg.preset}`,
        preferredScreenIdx: cfg.screenIdx,
        knownScreens: screens,
        requireSecondScreen: true,
      });
      if (cancelled) return;
      if (res.status === 'blocked') {
        setScreen2BlockedPrompt({
          url,
          screenIdx: cfg.screenIdx,
          screens,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeBranchId, settings, verifiedPublicOrigin]);

  const handleVerifySlipFile = async (file: File) => {
    setSlipChecking(true);
    setSlipResult(null);
    try {
      const dataUrl = await compressImageFile(file, 900, 0.85);
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      const mimeType = dataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg';
      const res = await fetch('/api/verify-slip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          expectedAmountLak: combinedNetDueBase,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPayError(data.error || 'ບໍ່ສາມາດກວດສະລິບໄດ້');
        return;
      }
      setSlipResult(data);
      if (data.reference && !payRef.trim()) {
        setPayRef(String(data.reference));
      }
    } catch {
      setPayError('ການກວດສະລິບຂັດຂ້ອງ ກະລຸນາລອງໃໝ່');
    } finally {
      setSlipChecking(false);
    }
  };

  const voiceControllerRef = useRef<PosVoiceController | null>(null);
  voiceControllerRef.current = {
    getState: () => ({
      billTab,
      orderType,
      selectedTableId,
      editingOrderId,
      cart,
      netTotal,
      payModalOpen,
    }),
    selectTakeawayMode: () => {
      handleBillTabClick('takeaway');
      setBillCollapsed(false);
    },
    selectTableForBill: (tableId: string) => {
      loadTableIntoPos(tableId);
    },
    setBillTab: (tab) => {
      handleBillTabClick(tab);
    },
    setCategoryFilter: (catId: string) => {
      setSelectedCat(catId);
    },
    loadOrderById: (orderId: string) => {
      const found = orders.find((o) => o.id === orderId);
      if (found) loadOrderIntoPos(found);
    },
    pushDirectItems: (items) => {
      items.forEach((it) =>
        pushItemToCart(it.product, it.modifiers || [], it.qty, it.note || '')
      );
    },
    removeOrAdjustCartItem: (productQuery, action, qty, note) => {
      const q = productQuery.trim().toLowerCase();
      if (!q) return false;
      let matched = false;
      setCart((prev) => {
        const idx = prev.findIndex(
          (i) => i.nameLo.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
        );
        if (idx < 0) return prev;
        matched = true;
        const next = [...prev];
        if (action === 'remove') {
          next.splice(idx, 1);
        } else if (action === 'decrease_qty') {
          const nextQty = next[idx].qty - Math.max(1, Number(qty) || 1);
          if (nextQty <= 0) next.splice(idx, 1);
          else next[idx] = { ...next[idx], qty: nextQty, lineTotal: nextQty * next[idx].unitPrice };
        } else if (action === 'set_qty') {
          const nextQty = Math.max(1, Number(qty) || 1);
          next[idx] = { ...next[idx], qty: nextQty, lineTotal: nextQty * next[idx].unitPrice };
        } else if (action === 'update_note') {
          next[idx] = { ...next[idx], note: note || '' };
        }
        return next;
      });
      return matched;
    },
    sendToKdsNow: async () => {
      await handleSendToKitchen();
      return editingOrderId;
    },
    holdBillNow: async () => {
      await handleHoldOrder();
    },
    openCheckoutModal: (opts) => {
      openPaymentModal(opts);
    },
    openDailyHistoryModal: () => {
      setHistoryOpen(true);
    },
    openBankQrModal: () => {
      setPayMethod('qr');
      if (editingOrderId) {
        openPaymentModal({ initialCredit: false });
      } else if (cart.length > 0) {
        openPaymentModal({ allowCreditDraft: true, initialCredit: true });
      } else {
        showToast(tr(language, 'ກະລຸນາເລືອກບິນກ່ອນເປີດໜ້າ QR ຮັບໂອນ', 'Select a bill before opening payment QR'));
      }
    },
  };

  useEffect(() => {
    registerPosVoiceController({
      getState: () => voiceControllerRef.current!.getState(),
      selectTakeawayMode: () => voiceControllerRef.current!.selectTakeawayMode(),
      selectTableForBill: (id) => voiceControllerRef.current!.selectTableForBill(id),
      setBillTab: (tab) => voiceControllerRef.current!.setBillTab(tab),
      setCategoryFilter: (catId) => voiceControllerRef.current!.setCategoryFilter(catId),
      loadOrderById: (id) => voiceControllerRef.current!.loadOrderById(id),
      pushDirectItems: (items) => voiceControllerRef.current!.pushDirectItems(items),
      removeOrAdjustCartItem: (pq, act, qty, note) =>
        voiceControllerRef.current!.removeOrAdjustCartItem(pq, act, qty, note),
      sendToKdsNow: () => voiceControllerRef.current!.sendToKdsNow(),
      holdBillNow: () => voiceControllerRef.current!.holdBillNow(),
      openCheckoutModal: (opts) => voiceControllerRef.current!.openCheckoutModal(opts),
      openDailyHistoryModal: () => voiceControllerRef.current!.openDailyHistoryModal(),
      openBankQrModal: () => voiceControllerRef.current!.openBankQrModal(),
    });
    return () => registerPosVoiceController(null);
  }, []);

  const modeBadgeLabel =
    orderType === 'dine_in'
      ? activeTable
        ? getTableLabel(activeTable)
        : activeOrder?.tableName || tr(language, 'ໜ້າຮ້ານ (ບໍ່ລະບຸໂຕະ)', 'Walk-in (No table)')
      : orderType === 'takeaway'
      ? tr(language, 'ຊື້ກັບບ້ານ', 'Takeaway')
      : tr(language, 'ຈັດສົ່ງ', 'Delivery');

  const kdsStageMeta = KDS_STAGE_STYLE[currentKdsStage];
  const isMemberReturning = (m: Member): boolean => (m.visitCount || 0) >= 2;

  const openEditCreditOrder = (co: Order) => {
    setEditingCreditOrder(co);
    setEditCrName(co.customerName || co.memberName || '');
    setEditCrPhone(co.customerPhone || '');
    setEditCrDueDate(co.creditDueDate || '');
    setEditCrNote(co.creditNote || co.note || '');
    setEditCrError(null);
  };

  const handleSaveCreditEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCreditOrder) return;
    setBusy(true);
    setEditCrError(null);
    try {
      const nextName = editCrName.trim();
      const nextPhone = editCrPhone.trim();
      const nextDue = editCrDueDate.trim();
      const nextNote = editCrNote.trim();
      await updateCreditOrderInfo(editingCreditOrder.id, {
        customerName: nextName,
        customerPhone: nextPhone,
        creditDueDate: nextDue,
        creditNote: nextNote,
        note: nextNote,
      });
      if (editingOrderId === editingCreditOrder.id) {
        setCustomerName(nextName);
        setCustomerPhone(nextPhone);
        setBillNote(nextNote);
      }
      showToast(
        tr(
          language,
          `ບັນທຶກຂໍ້ມູນບິນຕິດໜີ້ ${editingCreditOrder.orderNumber} ແລ້ວ`,
          `Updated credit bill ${editingCreditOrder.orderNumber}`
        )
      );
      setEditingCreditOrder(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission')) {
        setEditCrError(
          tr(
            language,
            'ບັນຊີນີ້ຍັງບໍ່ມີສິດແກ້ໄຂບິນຕິດໜີ້ — ກະລຸນາໃຊ້ບັນຊີເຈົ້າຂອງຮ້ານ',
            'No permission to edit credit bill — please use the owner account.'
          )
        );
      } else {
        setEditCrError(
          tr(language, 'ບໍ່ສາມາດບັນທຶກໄດ້ ກະລຸນາລອງໃໝ່', 'Could not save changes, please try again.')
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const renderCreditCard = (co: Order) => {
    const isOverdue = Boolean(co.creditDueDate && co.creditDueDate < todayStr);
    const isSelected = editingOrderId === co.id;
    const ms = co.openedAtMs || timestampToMs(co.createdAt);
    const cName =
      co.customerName ||
      co.memberName ||
      (co.memberId ? members.find((m) => m.id === co.memberId)?.name : '') ||
      tr(language, 'ບໍ່ລະບຸຊື່', 'No name');
    const cPhone =
      co.customerPhone ||
      (co.memberId ? members.find((m) => m.id === co.memberId)?.phone : '') ||
      '';
    return (
      <div
        key={`cr_${co.id}`}
        className={`w-[178px] sm:w-[190px] shrink-0 p-2 rounded-xl border-2 text-xs flex flex-col justify-between gap-1 transition ${
          isSelected
            ? 'border-rose-700 bg-rose-100/80 ring-2 ring-rose-600/25'
            : isOverdue
            ? 'border-rose-400 bg-rose-50/75 hover:border-rose-500'
            : 'border-rose-200 bg-white hover:border-rose-400'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => loadOrderIntoPos(co)}
            className="flex items-center gap-1 min-w-0 text-left cursor-pointer"
          >
            <Wallet className="w-3 h-3 text-rose-700 shrink-0" />
            <span className="font-mono-num text-[11px] font-extrabold text-[#1A241E] truncate">
              {co.tableName ? co.tableName.split('·')[0].trim() : co.orderNumber}
            </span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {co.creditDueDate && (
              <span
                className={`px-1 py-0.5 rounded text-[9px] font-mono-num font-bold leading-none ${
                  isOverdue ? 'bg-rose-600 text-white' : 'bg-rose-50 border border-rose-200 text-rose-700'
                }`}
              >
                {co.creditDueDate.slice(5)}
              </span>
            )}
            {canEditPos && (
              <button
                type="button"
                onClick={(ev) => {
                  ev.stopPropagation();
                  openEditCreditOrder(co);
                }}
                title={tr(language, 'ແກ້ໄຂຂໍ້ມູນ / ວັນທີນັດຊຳລະ', 'Edit debtor / due date')}
                className="p-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <Pencil className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => loadOrderIntoPos(co)}
          className="text-left min-w-0 space-y-0.5 cursor-pointer"
          title={tr(language, 'ກົດເພື່ອເປີດບິນຕິດໜີ້ດ້ານຂວາ', 'Click to open credit bill on right')}
        >
          <div className="text-[11px] font-bold text-[#1A241E] truncate leading-tight">
            {cName}
          </div>
          <div className="text-[9.5px] font-mono-num text-[#5C665E] truncate leading-tight">
            {cPhone ? `${cPhone} · ` : ''}
            {formatIsoToDDMMYY(formatDateYYYYMMDD(ms))}
          </div>
          <div className="pt-1 mt-0.5 border-t border-rose-100 flex items-baseline justify-between gap-1">
            <span className="text-[9.5px] font-bold text-rose-700">
              {tr(language, 'ຕິດໜີ້', 'Due')}
            </span>
            <span className="font-mono-num text-xs font-extrabold text-rose-700 truncate">
              {formatDisp(co.dueAmount || 0)}
            </span>
          </div>
        </button>
      </div>
    );
  };

  const renderReservationCard = (r: TableReservation) => {
    const preItems = r.preOrderItems || [];
    const prePreview = preItems
      .slice(0, 2)
      .map((it) => `${it.qty}× ${language === 'lo' ? it.nameLo : it.name}`)
      .join(', ');
    const extraCnt = Math.max(0, preItems.length - 2);
    const preTotal = r.preOrderTotal ?? preItems.reduce((s, i) => s + i.lineTotal, 0);
    const isSelected = Boolean(
      selectedReservationId === r.id || (r.linkedOrderId && editingOrderId === r.linkedOrderId)
    );
    const canPrintRes = r.status !== 'pending' && r.status !== 'cancelled';
    const bookedStr = formatDateTimeShort(timestampToMs(r.createdAt));
    const visitStr = `${formatIsoToDDMMYY(r.date)} - ${r.time}`;

    return (
      <div
        key={`res_${r.id}`}
        className={`w-[192px] sm:w-[206px] p-2 rounded-xl border-2 text-xs flex flex-col justify-between gap-1.5 transition shrink-0 ${
          isSelected
            ? 'border-violet-700 bg-violet-100/80 ring-2 ring-violet-700/20'
            : 'border-violet-300 bg-violet-50/75 hover:border-violet-400'
        }`}
      >
        <button
          type="button"
          onClick={() => loadReservationDirectly(r, undefined, true)}
          className="min-w-0 text-left cursor-pointer space-y-0.5"
          title={tr(language, 'ກົດເພື່ອເບິ່ງລາຍການຈອງໃນບິນ', 'Click to open booking in bill')}
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 min-w-0">
              <Calendar className="w-3 h-3 text-violet-700 shrink-0" />
              <span className="font-mono-num text-xs font-extrabold text-violet-900 shrink-0">
                {r.tableCode}
              </span>
            </div>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-bold shrink-0 leading-tight ${
                r.status === 'pending' ? 'bg-amber-500 text-white' : 'bg-violet-700 text-white'
              }`}
            >
              {r.status === 'pending'
                ? tr(language, 'ລໍຖ້າຢືນຢັນ', 'Pending')
                : tr(language, 'ຢືນຢັນແລ້ວ', 'Confirmed')}
            </span>
          </div>
          <div className="text-[11.5px] font-bold text-[#1A241E] truncate leading-tight pt-0.5">
            {r.guestName}
          </div>
          <div className="text-[10.5px] font-mono-num text-[#4B554E] truncate leading-tight">
            {r.guests} {tr(language, 'ຄົນ', 'ppl')} · {r.guestPhone}
          </div>
          <div className="pt-0.5 space-y-0.5 text-[10px] font-mono-num leading-tight">
            {bookedStr && (
              <div className="text-violet-800 font-semibold truncate">
                {tr(language, 'ຈອງ', 'Book')} {bookedStr}
              </div>
            )}
            <div className="text-violet-950 font-bold truncate">
              {tr(language, 'ເຂົ້າ', 'Visit')} {visitStr}
            </div>
          </div>
          {preItems.length > 0 && (
            <div className="text-[10px] text-[#14532D] font-semibold truncate pt-0.5">
              {prePreview}
              {extraCnt > 0 ? ` +${extraCnt}` : ''} ({formatDisp(preTotal)})
            </div>
          )}
        </button>

        <div className="flex items-center gap-1 pt-1.5 border-t border-violet-200/80">
          {r.status === 'pending' && (
            <button
              type="button"
              disabled={busy || !canEditPos}
              onClick={async () => {
                setBusy(true);
                try {
                  const linkedId = await updateReservationStatus(r.id, 'confirmed');
                  loadReservationDirectly(r, linkedId, true);
                  showToast(
                    preItems.length > 0
                      ? tr(
                          language,
                          `ຢືນຢັນການຈອງ ${r.tableCode} & ອອກບິນແລ້ວ`,
                          `Confirmed ${r.tableCode} & opened bill`
                        )
                      : tr(
                          language,
                          `ຢືນຢັນການຈອງ ${r.tableCode} & ສ້າງບິນແລ້ວ`,
                          `Confirmed ${r.tableCode} & created bill`
                        )
                  );
                } finally {
                  setBusy(false);
                }
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg bg-violet-700 text-white text-[10px] font-bold whitespace-nowrap hover:bg-violet-800 cursor-pointer"
            >
              <Check className="w-3 h-3 shrink-0" />
              {tr(language, 'ຢືນຢັນ', 'Confirm')}
            </button>
          )}
          {r.status === 'confirmed' && (
            <button
              type="button"
              disabled={busy || !canEditPos}
              onClick={async () => {
                setBusy(true);
                try {
                  const linkedId = await updateReservationStatus(r.id, 'seated');
                  loadReservationDirectly(r, linkedId, billTab === 'all');
                  showToast(tr(language, `ເປີດໂຕະ ${r.tableCode} ແລ້ວ`, `Seated ${r.tableCode}`));
                } finally {
                  setBusy(false);
                }
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg bg-[#B45309] text-white text-[10px] font-bold whitespace-nowrap hover:bg-[#92400E] cursor-pointer"
            >
              <UtensilsCrossed className="w-3 h-3 shrink-0" />
              {tr(language, 'ເຂົ້າໂຕະ', 'Seat')}
            </button>
          )}
          {canEditPos && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditingReservation(r)}
              title={tr(language, 'ແກ້ໄຂຂໍ້ມູນການຈອງ', 'Edit reservation')}
              className="p-1 rounded-lg border border-violet-300 bg-white text-violet-800 hover:bg-violet-100 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            disabled={!canPrintRes}
            onClick={() => setPrintReservation(r)}
            title={
              canPrintRes
                ? tr(language, 'ພິມໃບຈອງໂຕະ', 'Print booking slip')
                : tr(language, 'ຕ້ອງຢືນຢັນການຈອງກ່ອນພິມ', 'Confirm booking before printing')
            }
            className="p-1 rounded-lg border border-violet-300 bg-white text-violet-800 hover:bg-violet-100 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            {canPrintRes ? (
              <Printer className="w-3 h-3" />
            ) : (
              <Lock className="w-3 h-3 text-[#6B756D]" />
            )}
          </button>
          <button
            type="button"
            disabled={busy || !canEditPos}
            onClick={() => setCancelResTarget(r)}
            title={tr(language, 'ຍົກເລີກການຈອງ', 'Cancel booking')}
            className="p-1 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  // When viewing "All Open" bills, highlight the related category button(s) for the selected bill
  const relatedBillTabs = useMemo(() => {
    const set = new Set<BillTab>();
    if (billTab !== 'all') return set;
    if (selectedReservationId || activeReservationForBill) {
      set.add('online_booking');
    }
    if (isViewingCreditOrder) {
      set.add('credit');
      return set;
    }
    if (activeOrder) {
      if (!unseatedResOrderIds.has(activeOrder.id)) {
        set.add(activeOrder.orderType);
      }
      if (
        activeOrder.source === 'online' ||
        reservedOrderIds.has(activeOrder.id) ||
        Boolean(linkedActiveOnlineOrder)
      ) {
        set.add('online_booking');
      }
      if (
        (activeOrder.paymentStatus === 'credit' || activeOrder.paymentStatus === 'partial') &&
        (activeOrder.dueAmount || 0) > 0
      ) {
        set.add('credit');
      }
    } else if (editingOrderId) {
      if (!unseatedResOrderIds.has(editingOrderId)) {
        set.add(orderType);
      }
      if (linkedActiveOnlineOrder || reservedOrderIds.has(editingOrderId)) {
        set.add('online_booking');
      }
    }
    return set;
  }, [
    billTab,
    selectedReservationId,
    activeReservationForBill,
    isViewingCreditOrder,
    activeOrder,
    editingOrderId,
    orderType,
    reservedOrderIds,
    unseatedResOrderIds,
    linkedActiveOnlineOrder,
  ]);

  return (
    <div className="space-y-4 pb-20 md:pb-0">
      {toastMsg && (
        <div
          role="status"
          className="fixed top-16 right-3 sm:right-5 z-[60] max-w-md bg-[#14532D] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-lg flex items-center gap-2 border border-white/15"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="leading-snug">{toastMsg}</span>
        </div>
      )}

      {screen2BlockedPrompt && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 text-[#14532D] font-semibold">
            <Monitor className="w-4 h-4 shrink-0" />
            <span>
              {tr(
                language,
                'ກວດພົບຈໍທີ 2 (HDMI/USB) — ກົດປຸ່ມນີ້ເພື່ອເປີດຈໍລູກຄ້າ (ຫຼື ອະນຸຍາດ Pop-up 1 ຄັ້ງເພື່ອໃຫ້ເດັ້ງໂອໂຕທຸກຄັ້ງ)',
                'Monitor 2 detected — click to open Customer Display (allow Pop-ups once for automatic opening).'
              )}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const res = await openExternalDisplayWindow({
                  url: screen2BlockedPrompt.url,
                  preferredScreenIdx: screen2BlockedPrompt.screenIdx,
                  knownScreens: screen2BlockedPrompt.screens,
                });
                if (res.status === 'opened') {
                  setScreen2BlockedPrompt(null);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#114224] cursor-pointer"
            >
              {tr(language, 'ເປີດຈໍ 2 ດຽວນີ້', 'Open Screen 2')}
            </button>
            <button
              type="button"
              onClick={() => setScreen2BlockedPrompt(null)}
              className="p-1.5 rounded-lg text-[#5C665E] hover:bg-emerald-100 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Top Mode Filter Strip + Open Bills / Online & Reservations + History Button */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-2.5 sm:p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <HorizontalScrollStrip className="flex items-center gap-3 flex-1 min-w-0 pt-3 pb-1 pl-0.5 pr-3">
            {(
              [
                { key: 'dine_in', lo: 'ກິນທີ່ຮ້ານ', en: 'Dine-in', count: dineInOpenOrders.length },
                { key: 'takeaway', lo: 'ຊື້ກັບບ້ານ', en: 'Takeaway', count: takeawayOpenOrders.length },
                { key: 'delivery', lo: 'ຈັດສົ່ງ', en: 'Delivery', count: deliveryOpenOrders.length },
                {
                  key: 'online_booking',
                  lo: 'ອອນລາຍ / ຈອງ',
                  en: 'Online / Book',
                  count: onlineBookingCount,
                },
                {
                  key: 'credit',
                  lo: 'ບິນຕິດໜີ້',
                  en: 'Credit Bills',
                  count: unpaidCreditOrders.length,
                },
                { key: 'all', lo: 'ເບິ່ງທັງໝົດ', en: 'All Open', count: allTabsTotalCount },
              ] as const
            ).map((t) => {
              const active = billTab === t.key;
              const isRelated = !active && relatedBillTabs.has(t.key);
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => handleBillTabClick(t.key)}
                  className={`relative inline-flex items-center px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition cursor-pointer ${
                    active
                      ? t.key === 'credit'
                        ? 'bg-rose-700 text-white border-rose-700 shadow-sm'
                        : 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                      : isRelated
                      ? t.key === 'credit'
                        ? 'bg-rose-600 text-white border-rose-600 ring-2 ring-rose-300 shadow-sm'
                        : 'bg-[#B45309] text-white border-[#B45309] ring-2 ring-amber-300 shadow-sm'
                      : t.key === 'credit' && t.count > 0
                      ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                      : t.key === 'online_booking' && onlineReadyCount > 0
                      ? 'bg-emerald-50 text-[#14532D] border-emerald-400 hover:bg-emerald-100'
                      : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                  }`}
                >
                  <span>{language === 'lo' ? t.lo : t.en}</span>
                  <span
                    className={`absolute -top-2 -right-2 min-w-[20px] h-[20px] px-1 rounded-full font-mono-num text-[10px] font-bold flex items-center justify-center border border-white shadow-sm ${
                      isRelated
                        ? 'bg-[#14532D] text-white'
                        : t.key === 'credit' && t.count > 0
                        ? 'bg-rose-600 text-white'
                        : t.key === 'online_booking' && onlineReadyCount > 0
                        ? 'bg-emerald-600 text-white'
                        : t.key === 'online_booking' && t.count > 0
                        ? 'bg-[#B45309] text-white'
                        : t.count > 0
                        ? active
                          ? 'bg-[#B45309] text-white'
                          : 'bg-[#14532D] text-white'
                        : 'bg-stone-300 text-stone-700'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}

            {showTopTablePicker && (
              <select
                value={orderType === 'dine_in' ? selectedTableId : ''}
                onChange={(e) => handleTopTableSelect(e.target.value)}
                aria-label={tr(language, 'ເລືອກໂຕະ', 'Select Table')}
                className="ml-1 px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#14532D]/40 bg-emerald-50/60 text-xs font-bold text-[#14532D] shrink-0 cursor-pointer focus:outline-none focus:border-[#14532D]"
              >
                <option value="">
                  {availableTablesForNewBill.length === 0
                    ? tr(language, '-- ບໍ່ມີໂຕະວ່າງ --', '-- No available tables --')
                    : tr(language, '-- ເລືອກໂຕະ --', '-- Select Table --')}
                </option>
                {editingOrderId &&
                  activeTable &&
                  occupiedTableIds.has(activeTable.id) && (
                    <option value={activeTable.id}>
                      {getTableLabel(activeTable)} ({tr(language, 'ບິນປັດຈຸບັນ', 'current')})
                    </option>
                  )}
                {availableTablesForNewBill.map((t) => {
                  const res = activeReservations.find((r) => r.tableId === t.id);
                  const isRes = t.status === 'reserved' || Boolean(res);
                  return (
                    <option key={t.id} value={t.id}>
                      {getTableLabel(t)} ({t.seats} {tr(language, 'ບ່ອນ', 'seats')}
                      {isRes
                        ? ` · ● ${tr(language, 'ຈອງແລ້ວ', 'Reserved')}${res ? `: ${res.guestName}` : ''}`
                        : ''}
                      )
                    </option>
                  );
                })}
              </select>
            )}

            <button
              type="button"
              onClick={handleStartNewOrder}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#B45309] text-white text-xs font-bold whitespace-nowrap shrink-0 hover:bg-[#92400E] shadow-sm transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{tr(language, 'ອໍເດີໃໝ່', 'New Order')}</span>
            </button>
          </HorizontalScrollStrip>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setBillCollapsed(false);
                setMobileBillOpen(true);
              }}
              className={`${
                billCollapsed ? 'inline-flex' : 'md:hidden inline-flex'
              } items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold whitespace-nowrap cursor-pointer hover:bg-[#114224] transition`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>{tr(language, 'ສະແດງບິນ', 'Show Bill')}</span>
              {totalCartItems > 0 && (
                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded-full bg-white/25 leading-none">
                  {totalCartItems}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#14532D]/35 bg-emerald-50/70 text-xs font-bold text-[#14532D] hover:bg-emerald-100 whitespace-nowrap cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-[#14532D]" />
              <span>{tr(language, 'ເບິ່ງບິນລວມ', 'Daily Bills Summary')}</span>
            </button>
          </div>
        </div>

        {/* Sub-strip: Active Online Orders & Reservations OR Unpaid Credit Bills OR Filtered Open Bills */}
        {billTab === 'credit' ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-rose-800 inline-flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5" />
                  {tr(
                    language,
                    `ບິນຕິດໜີ້ຄ້າງຊຳລະ (${unpaidCreditOrders.length} ບິນ)`,
                    `Unpaid Credit Bills (${unpaidCreditOrders.length})`
                  )}
                </span>
                <span className="font-mono-num font-bold text-rose-700">
                  {tr(language, 'ຍອດຄ້າງລວມ:', 'Total Due:')} {formatDisp(totalCreditDueBase)}
                </span>
                {overdueCreditCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                    {tr(language, `ເກີນກຳນົດ ${overdueCreditCount}`, `${overdueCreditCount} overdue`)}
                  </span>
                )}
              </div>
              <div className="relative min-w-[180px] flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-rose-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={creditSearch}
                  onChange={(e) => setCreditSearch(e.target.value)}
                  placeholder={tr(language, 'ຄົ້ນຫາຊື່, ເບີໂທ, ໂຕະ, ເລກບິນ...', 'Search name, phone, bill...')}
                  className="w-full pl-8 pr-2.5 py-1 rounded-lg border border-rose-200 bg-white text-xs focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
            {filteredCreditOrders.length === 0 ? (
              <div className="text-xs text-[#6B756D] px-1 py-1">
                {unpaidCreditOrders.length === 0
                  ? tr(
                      language,
                      'ບໍ່ມີບິນຕິດໜີ້ຄ້າງຊຳລະ (ກົດ "ພັກ / ຕິດໜີ້" ຫຼື "ເກັບເງິນ → ຕິດໜີ້" ໃນບິນເພື່ອບັນທຶກບິນຕິດໜີ້ & ປ່ອຍໂຕະອະນາໄມ)',
                      'No unpaid credit bills. Use "Hold / Credit" or Checkout → Credit to record a bill and free the table for cleaning.'
                    )
                  : tr(language, 'ບໍ່ພົບບິນຕິດໜີ້ທີ່ຄົ້ນຫາ', 'No matching credit bills')}
              </div>
            ) : (
              <HorizontalScrollStrip className="flex items-stretch gap-2 pb-1">
                {filteredCreditOrders.map((co) => renderCreditCard(co))}
              </HorizontalScrollStrip>
            )}
            <div className="text-[10px] text-[#6B756D] px-1">
              {tr(
                language,
                '💡 ກົດບັດຕິດໜີ້ເພື່ອເປີດບິນດ້ານຂວາ ແລະ ຮັບຊຳລະ/ຫັກລົບໜີ້ · ເລື່ອນລູກກິ້ງເມົ້າຂຶ້ນ/ລົງເພື່ອເລື່ອນຊ້າຍ-ຂວາ',
                '💡 Click any credit card to open it in the right bill panel for repayment · Scroll mouse wheel to pan left/right.'
              )}
            </div>
          </div>
        ) : billTab === 'online_booking' ? (
          onlineBookingCount === 0 ? (
            <div className="text-xs text-[#6B756D] px-1 py-1">
              {tr(language, 'ບໍ່ມີອໍເດີ້ອອນລາຍ ຫຼື ລາຍການຈອງໂຕະທີ່ລໍຖ້າ', 'No active online orders or reservations')}
            </div>
          ) : (
            <HorizontalScrollStrip className="flex items-stretch gap-2 pb-1">
              {unifiedOnlineBookingEntries.map((entry) => {
                if (entry.kind === 'reservation') {
                  return renderReservationCard(entry.reservation);
                }

                const o = entry.order;
                const isSelected = Boolean(o.linkedOrderId && editingOrderId === o.linkedOrderId);
                const relTickets =
                  (o.linkedOrderId ? ticketsByOrderId.get(o.linkedOrderId) : undefined) ||
                  kitchenTickets.filter((t) => t.branchId === activeBranchId && t.orderNumber === o.orderNumber);
                const kdsState: 'none' | 'pending' | 'preparing' | 'ready' | 'served' =
                  relTickets.length === 0
                    ? 'none'
                    : relTickets.every((t) => t.status === 'served')
                    ? 'served'
                    : relTickets.every((t) => t.status === 'ready' || t.status === 'served')
                    ? 'ready'
                    : relTickets.some((t) => t.status === 'preparing' || t.status === 'ready' || t.status === 'served')
                    ? 'preparing'
                    : 'pending';

                const isReceived = o.status === 'received';
                const kdsDone =
                  !isReceived &&
                  (kdsState === 'ready' ||
                    kdsState === 'served' ||
                    o.status === 'ready' ||
                    o.status === 'delivering');
                const isPaid = o.paymentStatus === 'verified';
                const isHandedOver = Boolean(o.handedOver);
                const canPrint = !isReceived && isPaid;
                const itemCount = (o.items || []).length;
                const orderedStr = formatDateTimeShort(timestampToMs(o.createdAt));

                const statusBadge = isReceived
                  ? { lo: 'ລໍຖ້າຮັບ', en: 'Pending', cls: 'bg-[#B45309] text-white' }
                  : isHandedOver && isPaid
                  ? { lo: 'ຮັບເງິນ & ສົ່ງ ✓', en: 'Paid & Sent ✓', cls: 'bg-emerald-700 text-white' }
                  : isPaid && !isHandedOver
                  ? { lo: 'ຮັບເງິນແລ້ວ ✓', en: 'Paid ✓', cls: 'bg-emerald-600 text-white' }
                  : isHandedOver && !isPaid
                  ? { lo: 'ສົ່ງແລ້ວ · ລໍຖ້າເງິນ', en: 'Sent · Unpaid', cls: 'bg-amber-600 text-white' }
                  : kdsDone
                  ? { lo: 'ພ້ອມຮັບ/ພ້ອມສົ່ງ ✓', en: 'Ready ✓', cls: 'bg-[#14532D] text-white' }
                  : kdsState === 'preparing'
                  ? { lo: 'ກຳລັງແຕ່ງ', en: 'Cooking', cls: 'bg-sky-600 text-white' }
                  : { lo: 'ລໍຖ້າຄົວ', en: 'Wait KDS', cls: 'bg-emerald-700 text-white' };

                const baseReadyStatus: OnlineOrder['status'] =
                  o.status === 'confirmed' || o.status === 'preparing' ? 'ready' : o.status;

                return (
                  <div
                    key={`ol_${o.id}`}
                    className={`w-[192px] sm:w-[206px] p-2 rounded-xl border-2 text-xs flex flex-col justify-between gap-1.5 transition shrink-0 ${
                      isSelected
                        ? 'border-[#14532D] bg-emerald-100/80 ring-2 ring-[#14532D]/20'
                        : isReceived
                        ? 'border-amber-400 bg-amber-50/75 hover:border-amber-500'
                        : kdsDone
                        ? 'border-emerald-500 bg-emerald-50/65 hover:border-emerald-600'
                        : kdsState === 'preparing'
                        ? 'border-sky-400 bg-sky-50/55 hover:border-sky-500'
                        : 'border-emerald-300 bg-emerald-50/35 hover:border-emerald-400'
                    }`}
                  >
                    {/* Header & Compact Summary */}
                    <div
                      role={!isReceived ? 'button' : undefined}
                      tabIndex={!isReceived ? 0 : undefined}
                      onClick={() => {
                        if (!isReceived) {
                          loadOnlineOrderDirectly(o, undefined, true, true);
                          focusBillPanel(false);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (!isReceived && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          loadOnlineOrderDirectly(o, undefined, true, true);
                          focusBillPanel(false);
                        }
                      }}
                      title={
                        !isReceived
                          ? tr(language, 'ກົດເພື່ອເບິ່ງບິນນີ້ໃນ POS', 'Click to view this bill in POS')
                          : undefined
                      }
                      className={`min-w-0 space-y-0.5 ${!isReceived ? 'cursor-pointer' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          {o.orderType === 'delivery' ? (
                            <Truck className="w-3 h-3 text-[#B45309] shrink-0" />
                          ) : (
                            <ShoppingBag className="w-3 h-3 text-[#B45309] shrink-0" />
                          )}
                          <span className="font-mono-num text-[11px] font-extrabold text-[#1A241E] truncate">
                            {o.orderNumber}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-bold shrink-0 leading-tight whitespace-nowrap ${statusBadge.cls}`}
                        >
                          {language === 'lo' ? statusBadge.lo : statusBadge.en}
                        </span>
                      </div>

                      <div className="text-[11.5px] font-bold text-[#1A241E] truncate leading-tight pt-0.5">
                        {o.customerName}
                      </div>

                      <div className="text-[10px] font-mono-num text-[#4B554E] truncate leading-tight">
                        {o.orderType === 'pickup'
                          ? tr(language, 'ມາຮັບເອງ', 'Pickup')
                          : tr(language, 'ຈັດສົ່ງ', 'Delivery')}
                        {o.customerPhone ? ` · ${o.customerPhone}` : ''}
                      </div>

                      {o.orderType === 'delivery' && o.deliveryAddress && (
                        <div className="text-[9.5px] text-[#6B756D] truncate leading-tight">
                          {o.deliveryAddress}
                        </div>
                      )}

                      <div className="text-[10px] font-mono-num text-[#5C665E] font-semibold truncate pt-0.5 leading-tight">
                        {tr(language, 'ສັ່ງ', 'Order')} {orderedStr || '--'}
                      </div>

                      <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono-num pt-0.5 leading-tight">
                        <span className="font-bold text-[#1A241E]">
                          {itemCount} {tr(language, 'ລາຍການ', 'items')}
                        </span>
                        <span className="font-extrabold text-[#14532D] truncate">
                          {formatDisp(o.netTotal)}
                        </span>
                      </div>
                    </div>

                    {/* Compact Action Controls */}
                    <div className="pt-1.5 border-t border-black/10">
                      {isReceived ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy || !canEditPos}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const linkedId = await updateOnlineOrderStatus(
                                  o.id,
                                  'confirmed',
                                  undefined,
                                  undefined,
                                  { posOpened: true }
                                );
                                loadOnlineOrderDirectly(o, linkedId, true, true);
                                focusBillPanel(false);
                                showToast(
                                  tr(
                                    language,
                                    `ຢືນຢັນຮັບອໍເດີ້ ${o.orderNumber} · ໂຫຼດເຂົ້າບິນ & ສົ່ງຄົວ KDS ແລ້ວ!`,
                                    `Accepted ${o.orderNumber}, loaded bill & sent to KDS!`
                                  )
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg bg-[#14532D] text-white text-[10px] font-bold hover:bg-[#114224] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3 h-3 shrink-0" />
                            {tr(language, 'ຮັບ & ສົ່ງຄົວ', 'Accept')}
                          </button>
                          <button
                            type="button"
                            disabled={busy || !canEditPos}
                            onClick={() => setCancelOnlineTarget(o)}
                            className="p-1 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 disabled:opacity-40 cursor-pointer shrink-0"
                            title={tr(language, 'ຍົກເລີກອໍເດີ້', 'Cancel order')}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy || !canEditPos || !kdsDone || isPaid}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await updateOnlineOrderStatus(
                                  o.id,
                                  baseReadyStatus,
                                  'verified',
                                  undefined,
                                  !o.posOpened ? { posOpened: true } : undefined
                                );
                                loadOnlineOrderDirectly(o, undefined, true, true);
                                focusBillPanel(true);
                                showToast(
                                  tr(
                                    language,
                                    `ຢືນຢັນການຮັບເງິນ ${o.orderNumber} ແລ້ວ — ເປີດບິນດ້ານຂວາໃຫ້ແລ້ວ!`,
                                    `Payment verified for ${o.orderNumber} — bill opened on the right!`
                                  )
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            title={tr(language, 'ຢືນຢັນການຮັບເງິນ', 'Verify Payment')}
                            className={`flex-1 inline-flex items-center justify-center gap-0.5 px-1.5 py-1 rounded-lg border text-[9.5px] font-bold whitespace-nowrap transition ${
                              isPaid
                                ? 'bg-emerald-50 border-emerald-300 text-[#14532D] cursor-default'
                                : kdsDone
                                ? 'bg-[#14532D] border-[#14532D] text-white hover:bg-[#114224] cursor-pointer'
                                : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#8C8476] cursor-not-allowed'
                            }`}
                          >
                            {isPaid ? (
                              <Check className="w-2.5 h-2.5 shrink-0" />
                            ) : kdsDone ? (
                              <Wallet className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <Lock className="w-2.5 h-2.5 shrink-0" />
                            )}
                            <span>
                              {isPaid
                                ? tr(language, 'ຮັບເງິນ ✓', 'Paid ✓')
                                : tr(language, 'ຮັບເງິນ', 'Pay')}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={busy || !canEditPos || !kdsDone || isHandedOver}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await updateOnlineOrderStatus(
                                  o.id,
                                  o.orderType === 'delivery' ? 'delivering' : 'ready',
                                  undefined,
                                  undefined,
                                  {
                                    handedOver: true,
                                    ...(!o.posOpened ? { posOpened: true } : {}),
                                  }
                                );
                                loadOnlineOrderDirectly(o, undefined, true, true);
                                focusBillPanel(true);
                                showToast(
                                  tr(
                                    language,
                                    `${o.orderNumber} ຈັດສົ່ງສຳເລັດແລ້ວ — ເປີດບິນດ້ານຂວາໃຫ້ແລ້ວ!`,
                                    `${o.orderNumber} delivered — bill opened on the right!`
                                  )
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            title={tr(language, 'ຈັດສົ່ງລູກຄ້າສຳເລັດ', 'Delivery Done')}
                            className={`flex-1 inline-flex items-center justify-center gap-0.5 px-1.5 py-1 rounded-lg border text-[9.5px] font-bold whitespace-nowrap transition ${
                              isHandedOver
                                ? 'bg-emerald-50 border-emerald-300 text-[#14532D] cursor-default'
                                : kdsDone
                                ? 'bg-[#B45309] border-[#B45309] text-white hover:bg-[#92400E] cursor-pointer'
                                : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#8C8476] cursor-not-allowed'
                            }`}
                          >
                            {isHandedOver ? (
                              <Check className="w-2.5 h-2.5 shrink-0" />
                            ) : kdsDone ? (
                              <Truck className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <Lock className="w-2.5 h-2.5 shrink-0" />
                            )}
                            <span>
                              {isHandedOver
                                ? tr(language, 'ສົ່ງແລ້ວ ✓', 'Sent ✓')
                                : o.orderType === 'pickup'
                                ? tr(language, 'ມອບຮັບ', 'Give')
                                : tr(language, 'ຈັດສົ່ງ', 'Send')}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={!canPrint}
                            onClick={() => setPrintOnlineOrder(o)}
                            title={
                              canPrint
                                ? tr(language, 'ພິມໃບອໍເດີ້', 'Print slip')
                                : tr(language, 'ຢືນຢັນຮັບເງິນກ່ອນພິມ', 'Verify payment before printing')
                            }
                            className="p-1 rounded-lg border border-[#E5DFD3] bg-white text-[#4B554E] hover:bg-[#FAF7F2] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                          >
                            {canPrint ? (
                              <Printer className="w-3 h-3 text-[#14532D]" />
                            ) : (
                              <Lock className="w-3 h-3 text-[#8C8476]" />
                            )}
                          </button>

                          {!isHandedOver && (
                            <button
                              type="button"
                              disabled={busy || !canEditPos}
                              onClick={() => setCancelOnlineTarget(o)}
                              title={tr(language, 'ຍົກເລີກອໍເດີ້', 'Cancel order')}
                              className="p-1 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 disabled:opacity-40 cursor-pointer shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </HorizontalScrollStrip>
          )
        ) : billTab === 'dine_in' ? (
          sortedBranchTables.length > 0 || walkInDineInOrders.length > 0 ? (
            <div className="space-y-2">
              {/* Row 1: Pinned Takeaway button at the front + compact horizontal list of tables */}
              <HorizontalScrollStrip className="flex items-center gap-1.5 pb-1">
                <button
                  key="pinned_takeaway_btn"
                  type="button"
                  onClick={() => {
                    handleBillTabClick('takeaway');
                    setBillCollapsed(false);
                  }}
                  className={`px-3 py-1.5 rounded-xl border-2 text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition cursor-pointer ${
                    orderType === 'takeaway'
                      ? 'border-amber-700 bg-amber-600 text-white shadow-sm ring-2 ring-amber-300'
                      : 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>{tr(language, 'ຊື້ກັບບ້ານ (ບໍ່ນັ່ງ)', 'Takeaway (No Table)')}</span>
                </button>
                {sortedBranchTables.map((tbl) => {
                  const tableOrders = dineInOpenOrders.filter(
                    (o) => o.tableId === tbl.id || o.id === tbl.currentOrderId
                  );
                  const tableRes = activeReservations.filter((r) =>
                    tbl.status === 'reserved'
                      ? r.tableId === tbl.id
                      : r.tableId === tbl.id && r.date === todayStr
                  );
                  const isOccupied =
                    tableOrders.length > 0 ||
                    tbl.status === 'occupied' ||
                    tbl.status === 'billing';
                  const isCleaning = !isOccupied && tbl.status === 'cleaning';
                  const isReserved =
                    !isOccupied &&
                    !isCleaning &&
                    (tableRes.length > 0 || tbl.status === 'reserved');
                  const isInspected = inspectedDineInTableId === tbl.id;
                  const tableTitle = `${tbl.code} ${language === 'lo' ? tbl.nameLo || tbl.name : tbl.name}`;

                  return (
                    <button
                      key={`tbl_${tbl.id}`}
                      type="button"
                      onClick={() => setInspectedDineInTableId(tbl.id)}
                      className={`px-3 py-1.5 rounded-xl border-2 text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                        isOccupied
                          ? isInspected
                            ? 'border-rose-700 bg-rose-700 text-white shadow-sm ring-2 ring-rose-300'
                            : 'border-rose-400 bg-rose-100/90 text-rose-950 hover:bg-rose-200/80'
                          : isReserved
                          ? isInspected
                            ? 'border-violet-700 bg-violet-700 text-white shadow-sm ring-2 ring-violet-300'
                            : 'border-violet-400 bg-violet-100/85 text-violet-950 hover:bg-violet-200/75'
                          : isCleaning
                          ? isInspected
                            ? 'border-amber-600 bg-amber-600 text-white shadow-sm ring-2 ring-amber-300'
                            : 'border-amber-400 bg-amber-100/85 text-amber-950 hover:bg-amber-200/75'
                          : isInspected
                          ? 'border-[#14532D] bg-[#14532D] text-white shadow-sm ring-2 ring-emerald-300'
                          : 'border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] hover:border-[#14532D]/50 hover:bg-emerald-50/40'
                      }`}
                    >
                      {tableTitle}
                    </button>
                  );
                })}

                {walkInDineInOrders.length > 0 && (
                  <button
                    key="tbl_walkin_group"
                    type="button"
                    onClick={() => setInspectedDineInTableId('__walkin__')}
                    className={`px-3 py-1.5 rounded-xl border-2 text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      inspectedDineInTableId === '__walkin__'
                        ? 'border-rose-700 bg-rose-700 text-white shadow-sm ring-2 ring-rose-300'
                        : 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                    }`}
                  >
                    {tr(language, 'ບໍ່ລະບຸໂຕະ', 'Walk-in')} ({walkInDineInOrders.length})
                  </button>
                )}
              </HorizontalScrollStrip>

              {/* Row 2: Compact 3-line bill card(s) shown ONLY after selecting a table */}
              {inspectedDineInTableId && (() => {
                if (inspectedDineInTableId === '__walkin__') {
                  return (
                    <HorizontalScrollStrip className="flex items-stretch gap-2 pt-2 border-t border-[#F0EAE0] pb-1">
                      {walkInDineInOrders.map((ord) => {
                        const stage = getOrderKdsStage(ord.id);
                        const stageStyle = KDS_STAGE_STYLE[stage];
                        const statusText = ord.isHeld
                          ? `⏸ ${tr(language, 'ພັກໄວ້', 'Held')}`
                          : stage === 'pending'
                          ? tr(language, 'ສັ່ງແລ້ວ', 'Ordered')
                          : language === 'lo'
                          ? stageStyle.lo
                          : stageStyle.en;
                        const openedMs = ord.openedAtMs || timestampToMs(ord.createdAt);
                        const selected = editingOrderId === ord.id && !selectedReservationId;
                        const ordMem = ord.memberId ? members.find((m) => m.id === ord.memberId) : undefined;
                        const dispName =
                          ord.customerName ||
                          ord.memberName ||
                          ordMem?.name ||
                          tr(language, 'ລູກຄ້າທົ່ວໄປ', 'Walk-in');
                        const dispPhone = ord.customerPhone || ordMem?.phone || '';
                        return (
                          <button
                            key={`wi_bill_${ord.id}`}
                            type="button"
                            onClick={() => {
                              loadOrderIntoPos(ord);
                              focusBillPanel(true);
                            }}
                            className={`w-[186px] sm:w-[200px] shrink-0 px-3 py-2 rounded-xl border-2 text-left text-xs flex flex-col justify-between gap-1 transition cursor-pointer ${
                              selected
                                ? 'border-[#14532D] bg-[#14532D]/10 ring-2 ring-[#14532D]/20'
                                : 'border-rose-300 bg-rose-50/60 hover:bg-rose-50'
                            }`}
                          >
                            {/* Line 1: Table/Order + Status */}
                            <div className="flex items-center justify-between gap-1.5 min-w-0">
                              <span className="font-mono-num font-bold text-[#1A241E] truncate">
                                {ord.tableName || ord.orderNumber}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                                  ord.isHeld
                                    ? 'bg-amber-100 text-amber-900 border-amber-400'
                                    : stageStyle.chipCls
                                }`}
                              >
                                {statusText}
                              </span>
                            </div>
                            {/* Line 2: Name + Phone icon + Phone */}
                            <div className="flex items-center gap-1.5 text-[10.5px] text-[#4B554E] font-medium min-w-0">
                              <span className="truncate">{dispName}</span>
                              <span className="inline-flex items-center gap-0.5 font-mono-num text-[#5C665E] shrink-0">
                                <Phone className="w-2.5 h-2.5 shrink-0" />
                                <span>{dispPhone || '--'}</span>
                              </span>
                            </div>
                            {/* Line 3: Clock + Time + Net Total */}
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C665E] font-mono-num pt-0.5 border-t border-black/10">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3 shrink-0" />
                                {openedMs > 0 ? formatTimeHHMM(openedMs) : '--:--'}
                              </span>
                              <span className="font-extrabold text-[#14532D]">
                                {formatDisp(ord.netTotal)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </HorizontalScrollStrip>
                  );
                }

                const tbl = sortedBranchTables.find((t) => t.id === inspectedDineInTableId);
                if (!tbl) return null;

                const tableOrders = dineInOpenOrders.filter(
                  (o) => o.tableId === tbl.id || o.id === tbl.currentOrderId
                );
                const tableRes = activeReservations.filter((r) =>
                  tbl.status === 'reserved'
                    ? r.tableId === tbl.id
                    : r.tableId === tbl.id && r.date === todayStr
                );
                const hasConfirmedToday = activeReservations.some(
                  (r) => r.tableId === tbl.id && r.status === 'confirmed' && r.date === todayStr
                );
                const isCleaningCard = tableOrders.length === 0 && tbl.status === 'cleaning';

                return (
                  <HorizontalScrollStrip className="flex items-stretch gap-2 pt-2 border-t border-[#F0EAE0] pb-1">
                    {tableOrders.map((ord) => {
                      const stage = getOrderKdsStage(ord.id);
                      const stageStyle = KDS_STAGE_STYLE[stage];
                      const statusText = ord.isHeld
                        ? `⏸ ${tr(language, 'ພັກໄວ້', 'Held')}`
                        : stage === 'pending'
                        ? tr(language, 'ສັ່ງແລ້ວ', 'Ordered')
                        : language === 'lo'
                        ? stageStyle.lo
                        : stageStyle.en;
                      const openedMs =
                        ord.openedAtMs || tbl.occupiedAtMs || timestampToMs(ord.createdAt);
                      const selected = editingOrderId === ord.id && !selectedReservationId;
                      const ordMem = ord.memberId
                        ? members.find((m) => m.id === ord.memberId)
                        : undefined;
                      const dispName =
                        ord.customerName ||
                        ord.memberName ||
                        ordMem?.name ||
                        tr(language, 'ລູກຄ້າທົ່ວໄປ', 'Walk-in');
                      const dispPhone = ord.customerPhone || ordMem?.phone || '';

                      return (
                        <button
                          key={`tbl_bill_${ord.id}`}
                          type="button"
                          onClick={() => {
                            loadOrderIntoPos(ord);
                            focusBillPanel(true);
                          }}
                          className={`w-[192px] sm:w-[210px] shrink-0 px-3 py-2 rounded-xl border-2 text-left text-xs flex flex-col justify-between gap-1 transition cursor-pointer ${
                            selected
                              ? 'border-[#14532D] bg-[#14532D]/10 ring-2 ring-[#14532D]/20'
                              : 'border-rose-300 bg-rose-50/60 hover:bg-rose-50'
                          }`}
                        >
                          {/* Line 1: Table name + Status */}
                          <div className="flex items-center justify-between gap-1.5 min-w-0">
                            <span className="font-mono-num font-extrabold text-[#1A241E] truncate">
                              {ord.tableName || getTableLabel(tbl)}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                                ord.isHeld
                                  ? 'bg-amber-100 text-amber-900 border-amber-400'
                                  : stageStyle.chipCls
                              }`}
                            >
                              {statusText}
                            </span>
                          </div>

                          {/* Line 2: Customer Name + Phone icon + Phone */}
                          <div className="flex items-center justify-between gap-1.5 text-[10.5px] text-[#4B554E] font-medium min-w-0">
                            <span className="truncate">{dispName}</span>
                            <span className="inline-flex items-center gap-0.5 font-mono-num text-[#5C665E] shrink-0">
                              <Phone className="w-2.5 h-2.5 shrink-0" />
                              <span>{dispPhone || '--'}</span>
                            </span>
                          </div>

                          {/* Line 3: Clock + Entry Time + Net Total */}
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C665E] font-mono-num pt-0.5 border-t border-black/10">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 shrink-0" />
                              {openedMs > 0 ? formatTimeHHMM(openedMs) : '--:--'}
                            </span>
                            <span className="font-extrabold text-[#14532D]">
                              {formatDisp(ord.netTotal)}
                            </span>
                          </div>
                        </button>
                      );
                    })}

                    {tableRes.map((r) => {
                      const preTotal =
                        r.preOrderTotal ??
                        (r.preOrderItems || []).reduce((s, i) => s + i.lineTotal, 0);
                      const isResSelected = Boolean(
                        selectedReservationId === r.id ||
                          (r.linkedOrderId && editingOrderId === r.linkedOrderId)
                      );
                      return (
                        <button
                          key={`tbl_res_${r.id}`}
                          type="button"
                          onClick={() => {
                            loadReservationDirectly(r, undefined, true);
                            focusBillPanel(true);
                          }}
                          className={`w-[192px] sm:w-[210px] shrink-0 px-3 py-2 rounded-xl border-2 text-left text-xs flex flex-col justify-between gap-1 transition cursor-pointer ${
                            isResSelected
                              ? 'border-violet-700 bg-violet-100/80 ring-2 ring-violet-700/20'
                              : 'border-violet-300 bg-violet-50/75 hover:bg-violet-100/70'
                          }`}
                        >
                          {/* Line 1: Table + Reserved Status */}
                          <div className="flex items-center justify-between gap-1.5 min-w-0">
                            <span className="font-mono-num font-extrabold text-violet-950 truncate">
                              {r.tableCode} {language === 'lo' ? tbl.nameLo || tbl.name : tbl.name}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-700 text-white whitespace-nowrap shrink-0">
                              {r.status === 'pending'
                                ? tr(language, 'ລໍຖ້າຢືນຢັນ', 'Pending')
                                : tr(language, 'ຈອງແລ້ວ', 'Reserved')}
                            </span>
                          </div>
                          {/* Line 2: Guest Name + Phone icon + Phone */}
                          <div className="flex items-center justify-between gap-1.5 text-[10.5px] text-[#4B554E] font-medium min-w-0">
                            <span className="truncate">{r.guestName}</span>
                            <span className="inline-flex items-center gap-0.5 font-mono-num text-[#5C665E] shrink-0">
                              <Phone className="w-2.5 h-2.5 shrink-0" />
                              <span>{r.guestPhone || '--'}</span>
                            </span>
                          </div>
                          {/* Line 3: Clock + Visit Time + Pre-order / Guests */}
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C665E] font-mono-num pt-0.5 border-t border-violet-200/80">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 shrink-0" />
                              {r.time}
                            </span>
                            <span className="font-extrabold text-[#14532D]">
                              {preTotal > 0
                                ? formatDisp(preTotal)
                                : `${r.guests} ${tr(language, 'ຄົນ', 'ppl')}`}
                            </span>
                          </div>
                        </button>
                      );
                    })}

                    {tableOrders.length === 0 && tableRes.length === 0 && isCleaningCard && (
                      <div className="w-[192px] sm:w-[210px] shrink-0 px-3 py-2 rounded-xl border-2 border-amber-300 bg-amber-50/75 text-left text-xs flex flex-col justify-between gap-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono-num font-extrabold text-[#1A241E] truncate">
                            {tbl.code} {language === 'lo' ? tbl.nameLo || tbl.name : tbl.name}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border border-amber-400 bg-amber-100 text-[#92400E] whitespace-nowrap">
                            {tr(language, 'ອະນາໄມ', 'Cleaning')}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={busy || !canEditPos}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const nextSt = hasConfirmedToday ? 'reserved' : 'available';
                              await updateTableStatus(tbl.id, nextSt);
                              showToast(
                                tr(
                                  language,
                                  `${getTableLabel(tbl)} ອະນາໄມແລ້ວ — ປ່ຽນເປັນ "${
                                    nextSt === 'reserved' ? 'ຈອງແລ້ວ' : 'ວ່າງ'
                                  }"`,
                                  `${getTableLabel(tbl)} cleaned — marked ${nextSt}`
                                )
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-[#14532D] text-white text-[10.5px] font-bold hover:bg-[#114224] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3 h-3 shrink-0" />
                          <span>{tr(language, 'ອະນາໄມແລ້ວ', 'Clean Done')}</span>
                        </button>
                      </div>
                    )}

                    {tableOrders.length === 0 && tableRes.length === 0 && !isCleaningCard && (
                      <button
                        type="button"
                        onClick={() => {
                          loadTableIntoPos(tbl.id);
                          focusBillPanel(true);
                        }}
                        className={`w-[192px] sm:w-[210px] shrink-0 px-3 py-2 rounded-xl border-2 text-left text-xs flex flex-col justify-between gap-1 transition cursor-pointer ${
                          orderType === 'dine_in' && selectedTableId === tbl.id && !editingOrderId
                            ? 'border-[#14532D] bg-[#14532D]/10 ring-2 ring-[#14532D]/20'
                            : 'border-[#E5DFD3] bg-[#FAF7F2] hover:border-[#14532D]/50 hover:bg-emerald-50/40'
                        }`}
                      >
                        {/* Line 1: Table name + Free status */}
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span className="font-mono-num font-extrabold text-[#1A241E] truncate">
                            {tbl.code} {language === 'lo' ? tbl.nameLo || tbl.name : tbl.name}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-[#14532D] whitespace-nowrap shrink-0">
                            {tr(language, 'ວ່າງ', 'Free')}
                          </span>
                        </div>
                        {/* Line 2: Seats / Walk-in */}
                        <div className="flex items-center justify-between gap-1.5 text-[10.5px] text-[#4B554E] font-medium min-w-0">
                          <span className="truncate">
                            {tbl.seats} {tr(language, 'ບ່ອນນັ່ງ', 'seats')}
                          </span>
                          <span className="inline-flex items-center gap-0.5 font-mono-num text-[#5C665E] shrink-0">
                            <Phone className="w-2.5 h-2.5 shrink-0" />
                            <span>--</span>
                          </span>
                        </div>
                        {/* Line 3: Clock + Open Bill Action */}
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C665E] font-mono-num pt-0.5 border-t border-[#E5DFD3]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 shrink-0" />
                            --:--
                          </span>
                          <span className="font-bold text-[#14532D]">
                            {tr(language, 'ເປີດບິນໃໝ່', 'Open Bill')}
                          </span>
                        </div>
                      </button>
                    )}
                  </HorizontalScrollStrip>
                );
              })()}
            </div>
          ) : (
            <div className="text-xs text-[#6B756D] px-1 py-0.5">
              {tr(
                language,
                'ຍັງບໍ່ມີໂຕະໃນສາຂານີ້ — ກະລຸນາເພີ່ມໂຕະໃນໜ້າ "ໂຕະ & ການຈອງ"',
                'No tables configured for this branch yet'
              )}
            </div>
          )
        ) : billTab === 'all' ? (
          allTabsTotalCount > 0 ? (
            <HorizontalScrollStrip className="flex items-stretch gap-2 pb-1">
              {openOrders.map((ord) => {
                const stage = getOrderKdsStage(ord.id);
                const stageStyle = KDS_STAGE_STYLE[stage];
                const tbl = ord.tableId ? branchTables.find((t) => t.id === ord.tableId) : null;
                const openedMs =
                  ord.openedAtMs || tbl?.occupiedAtMs || timestampToMs(ord.createdAt);
                const selected = editingOrderId === ord.id && !selectedReservationId;
                const isFromReservation = reservedOrderIds.has(ord.id);
                const isOnlineSource = ord.source === 'online' && !isFromReservation;
                const ordMem = ord.memberId ? members.find((m) => m.id === ord.memberId) : undefined;
                const dispName =
                  ord.customerName ||
                  ord.memberName ||
                  ordMem?.name ||
                  (isFromReservation
                    ? tr(language, 'ຈອງໂຕະ', 'Reserved')
                    : isOnlineSource
                    ? tr(language, 'ອອນລາຍ', 'Online')
                    : ord.orderType === 'takeaway'
                    ? tr(language, 'ຊື້ກັບບ້ານ', 'Takeaway')
                    : ord.orderType === 'delivery'
                    ? tr(language, 'ຈັດສົ່ງ', 'Delivery')
                    : tr(language, 'ກິນທີ່ຮ້ານ', 'Dine-in'));
                const dispPhone = ord.customerPhone || ordMem?.phone || '';

                return (
                  <button
                    key={`ord_${ord.id}`}
                    type="button"
                    onClick={() => {
                      loadOrderIntoPos(ord);
                      focusBillPanel(true);
                    }}
                    className={`px-3 py-2 rounded-xl border-2 text-left text-xs shrink-0 transition cursor-pointer w-[192px] sm:w-[204px] flex flex-col justify-between gap-1 ${
                      selected
                        ? 'border-[#14532D] bg-[#14532D]/8 ring-1 ring-[#14532D]/20'
                        : isFromReservation
                        ? 'border-violet-300 bg-violet-50/70 hover:bg-violet-100/70'
                        : isOnlineSource
                        ? 'border-amber-300 bg-amber-50/70 hover:bg-amber-100/60'
                        : ord.orderType === 'dine_in'
                        ? 'border-rose-200 bg-rose-50/45 hover:bg-rose-50'
                        : 'border-[#E5DFD3] bg-[#FAF7F2] hover:bg-[#EFE9DD]'
                    }`}
                  >
                    {/* Line 1: Table / Order + Status */}
                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                      <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#1A241E] truncate">
                        {ord.orderType === 'delivery' ? (
                          <Truck className="w-3 h-3 text-[#B45309] shrink-0" />
                        ) : ord.orderType === 'takeaway' ? (
                          <ShoppingBag className="w-3 h-3 text-[#14532D] shrink-0" />
                        ) : (
                          <UtensilsCrossed className="w-3 h-3 text-rose-700 shrink-0" />
                        )}
                        <span className="truncate">{ord.tableName || ord.orderNumber}</span>
                      </span>
                      {ord.isHeld ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap bg-amber-100 text-amber-900 border-amber-400 shrink-0">
                          ⏸ {tr(language, 'ພັກໄວ້', 'Held')}
                        </span>
                      ) : isOnlineSource && (stage === 'ready' || stage === 'served') ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap bg-emerald-100 text-[#14532D] border-emerald-400 shrink-0">
                          {tr(language, 'ແຕ່ງສຳເລັດ ✓', 'Cooked ✓')}
                        </span>
                      ) : (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${stageStyle.chipCls}`}
                        >
                          {stage === 'pending'
                            ? tr(language, 'ສັ່ງແລ້ວ', 'Ordered')
                            : language === 'lo'
                            ? stageStyle.lo
                            : stageStyle.en}
                        </span>
                      )}
                    </div>
                    {/* Line 2: Name + Phone icon + Phone */}
                    <div className="flex items-center justify-between gap-1.5 text-[10.5px] text-[#4B554E] font-medium min-w-0">
                      <span className="truncate">{dispName}</span>
                      <span className="inline-flex items-center gap-0.5 font-mono-num text-[#5C665E] shrink-0">
                        <Phone className="w-2.5 h-2.5 shrink-0" />
                        <span>{dispPhone || '--'}</span>
                      </span>
                    </div>
                    {/* Line 3: Clock + Time + Net Total */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C665E] font-mono-num pt-0.5 border-t border-black/10">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 shrink-0" />
                        {openedMs > 0 ? formatTimeHHMM(openedMs) : '--:--'}
                      </span>
                      <span className="font-bold text-[#14532D]">{formatDisp(ord.netTotal)}</span>
                    </div>
                  </button>
                );
              })}

              {unlinkedActiveOnlineOrders.map((o) => {
                const isSelected = Boolean(o.linkedOrderId && editingOrderId === o.linkedOrderId);
                const isReceived = o.status === 'received';
                const ms = timestampToMs(o.createdAt);
                return (
                  <button
                    key={`all_ol_${o.id}`}
                    type="button"
                    onClick={() => {
                      if (isReceived) {
                        setBillTab('online_booking');
                      } else {
                        loadOnlineOrderDirectly(o, undefined, true, true);
                      }
                    }}
                    className={`w-[186px] sm:w-[200px] shrink-0 p-2 rounded-xl border-2 text-left text-xs flex flex-col justify-between gap-1 transition cursor-pointer ${
                      isSelected
                        ? 'border-[#14532D] bg-emerald-50/70 ring-1 ring-[#14532D]/20'
                        : isReceived
                        ? 'border-[#B45309] bg-amber-50 hover:bg-amber-100/70'
                        : 'border-amber-300 bg-amber-50/55 hover:bg-amber-100/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <span className="inline-flex items-center gap-1 font-mono-num text-[11px] font-extrabold text-[#92400E] truncate">
                        {o.orderType === 'delivery' ? (
                          <Truck className="w-3 h-3 shrink-0" />
                        ) : (
                          <ShoppingBag className="w-3 h-3 shrink-0" />
                        )}
                        {o.orderNumber}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 leading-tight ${
                          isReceived ? 'bg-[#B45309] text-white' : 'bg-[#14532D] text-white'
                        }`}
                      >
                        {isReceived
                          ? tr(language, 'ອອນລາຍໃໝ່', 'New')
                          : tr(language, 'ອອນລາຍ', 'Online')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 text-[10.5px] font-medium text-[#1A241E] min-w-0">
                      <span className="truncate font-bold">{o.customerName}</span>
                      <span className="inline-flex items-center gap-0.5 font-mono-num text-[#5C665E] shrink-0">
                        <Phone className="w-2.5 h-2.5 shrink-0" />
                        <span>{o.customerPhone || '--'}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-amber-200/70 text-[10.5px] font-mono-num">
                      <span className="inline-flex items-center gap-1 text-[#6B756D]">
                        <Clock className="w-3 h-3 shrink-0" />
                        {ms > 0 ? formatTimeHHMM(ms) : '--:--'}
                      </span>
                      <span className="font-bold text-[#14532D]">{formatDisp(o.netTotal)}</span>
                    </div>
                  </button>
                );
              })}

              {activeReservations.map((r) => renderReservationCard(r))}
              {unpaidCreditOrders.map((co) => renderCreditCard(co))}
            </HorizontalScrollStrip>
          ) : (
            <div className="text-xs text-[#6B756D] px-1 py-0.5">
              {tr(language, 'ຍັງບໍ່ມີບິນຄ້າງ ຫຼື ລາຍການຈອງ', 'No open bills, bookings, or credit bills')}
            </div>
          )
        ) : displayedOpenOrders.length > 0 ? (
          <HorizontalScrollStrip className="flex gap-2 pb-0.5">
            {displayedOpenOrders.map((ord) => {
              const stage = getOrderKdsStage(ord.id);
              const stageStyle = KDS_STAGE_STYLE[stage];
              const tbl = ord.tableId ? branchTables.find((t) => t.id === ord.tableId) : null;
              const openedMs =
                ord.openedAtMs || tbl?.occupiedAtMs || timestampToMs(ord.createdAt);
              const selected = editingOrderId === ord.id;
              const isFromReservation = reservedOrderIds.has(ord.id);
              const isOnlineSource = ord.source === 'online' && !isFromReservation;
              const ordMem = ord.memberId ? members.find((m) => m.id === ord.memberId) : undefined;
              const dispName =
                ord.customerName ||
                ord.memberName ||
                ordMem?.name ||
                (ord.orderType === 'takeaway'
                  ? tr(language, 'ຊື້ກັບບ້ານ', 'Takeaway')
                  : tr(language, 'ຈັດສົ່ງ', 'Delivery'));
              const dispPhone = ord.customerPhone || ordMem?.phone || '';

              return (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => {
                    loadOrderIntoPos(ord);
                    focusBillPanel(true);
                  }}
                  className={`px-3 py-2 rounded-xl border-2 text-left text-xs shrink-0 transition cursor-pointer w-[192px] sm:w-[204px] flex flex-col justify-between gap-1 ${
                    selected
                      ? 'border-[#14532D] bg-[#14532D]/8 ring-1 ring-[#14532D]/20'
                      : isFromReservation
                      ? 'border-violet-300 bg-violet-50/70 hover:bg-violet-100/70'
                      : isOnlineSource
                      ? 'border-amber-300 bg-amber-50/70 hover:bg-amber-100/60'
                      : ord.orderType === 'dine_in'
                      ? 'border-rose-200 bg-rose-50/45 hover:bg-rose-50'
                      : 'border-[#E5DFD3] bg-[#FAF7F2] hover:bg-[#EFE9DD]'
                  }`}
                >
                  {/* Line 1: Order / Table + Status */}
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="font-mono-num font-bold text-[#1A241E] truncate">
                      {ord.tableName || ord.orderNumber}
                    </span>
                    {ord.isHeld ? (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap bg-amber-100 text-amber-900 border-amber-400 shrink-0">
                        ⏸ {tr(language, 'ພັກໄວ້', 'Held')}
                      </span>
                    ) : isOnlineSource && (stage === 'ready' || stage === 'served') ? (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap bg-emerald-100 text-[#14532D] border-emerald-400 shrink-0">
                        {tr(language, 'ແຕ່ງສຳເລັດ ✓', 'Cooked ✓')}
                      </span>
                    ) : (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${stageStyle.chipCls}`}
                      >
                        {stage === 'pending'
                          ? tr(language, 'ສັ່ງແລ້ວ', 'Ordered')
                          : language === 'lo'
                          ? stageStyle.lo
                          : stageStyle.en}
                      </span>
                    )}
                  </div>
                  {/* Line 2: Customer Name + Phone icon + Phone */}
                  <div className="flex items-center justify-between gap-1.5 text-[10.5px] text-[#4B554E] font-medium min-w-0">
                    <span className="truncate">{dispName}</span>
                    <span className="inline-flex items-center gap-0.5 font-mono-num text-[#5C665E] shrink-0">
                      <Phone className="w-2.5 h-2.5 shrink-0" />
                      <span>{dispPhone || '--'}</span>
                    </span>
                  </div>
                  {/* Line 3: Clock + Time + Net Total */}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C665E] font-mono-num pt-0.5 border-t border-black/10">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 shrink-0" />
                      {openedMs > 0 ? formatTimeHHMM(openedMs) : '--:--'}
                    </span>
                    <span className="font-bold text-[#14532D]">{formatDisp(ord.netTotal)}</span>
                  </div>
                </button>
              );
            })}
          </HorizontalScrollStrip>
        ) : (
          <div className="text-xs text-[#6B756D] px-1 py-0.5">
            {tr(language, 'ຍັງບໍ່ມີບິນຄ້າງໃນໝວດນີ້', 'No open bills in this category')}
          </div>
        )}

        {/* POS-only Cleaning Completion Strip (tables move to 'cleaning' automatically after checkout or credit close) */}
        {cleaningTables.length > 0 &&
          (billTab === 'dine_in' || billTab === 'credit' || billTab === 'all') && (
          <div className="pt-2 border-t border-amber-200/80 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#92400E] shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-[#B45309]" />
              {tr(
                language,
                `ກຳລັງອະນາໄມ (${cleaningTables.length} ໂຕະ):`,
                `Cleaning (${cleaningTables.length}):`
              )}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {cleaningTables.map((ct) => {
                const hasConfirmedToday = activeReservations.some(
                  (r) => r.tableId === ct.id && r.status === 'confirmed' && r.date === todayStr
                );
                return (
                  <button
                    key={ct.id}
                    type="button"
                    disabled={busy || !canEditPos}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const nextSt = hasConfirmedToday ? 'reserved' : 'available';
                        await updateTableStatus(ct.id, nextSt);
                        showToast(
                          tr(
                            language,
                            `${getTableLabel(ct)} ອະນາໄມແລ້ວ — ປ່ຽນເປັນ "${
                              nextSt === 'reserved' ? 'ຈອງແລ້ວ' : 'ວ່າງ'
                            }"`,
                            `${getTableLabel(ct)} cleaned — marked ${nextSt}`
                          )
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-bold text-[#92400E] hover:bg-[#14532D] hover:text-white hover:border-[#14532D] transition cursor-pointer disabled:opacity-45"
                    title={tr(
                      language,
                      'ກົດເມື່ອອະນາໄມໂຕະສຳເລັດເພື່ອເປີດຮັບແຂກໃໝ່',
                      'Click when table is cleaned to reopen'
                    )}
                  >
                    <span>{ct.code}</span>
                    <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-white/80 text-[#14532D]">
                      <Check className="w-3 h-3" />
                      {tr(language, 'ອະນາໄມແລ້ວ', 'Clean Done')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Split Grid (Tablet md: matches Laptop side-by-side!) */}
      <div className="pos-split-grid grid grid-cols-1 md:grid-cols-12 gap-3.5 lg:gap-5 items-start">
        {/* Left: Catalog */}
        <div
          className={
            billCollapsed
              ? 'pos-catalog-col-full md:col-span-12 space-y-3'
              : 'pos-catalog-col md:col-span-7 lg:col-span-8 xl:col-span-8 space-y-3'
          }
        >
          {/* Search & Category Tabs */}
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3 sm:p-3.5 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={LABELS[language].searchPlaceholder}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs sm:text-sm focus:outline-none focus:border-[#14532D]"
              />
            </div>

            <HorizontalScrollStrip className="flex items-center gap-1.5 sm:gap-2 pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedCat('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCat === 'all'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                }`}
              >
                {tr(language, 'ທັງໝົດ', 'All')}
              </button>
              {sortedActiveCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCat === cat.id
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                  }`}
                >
                  {language === 'lo' ? cat.nameLo : cat.name}
                </button>
              ))}
            </HorizontalScrollStrip>
          </div>

          {/* Product Cards: single continuous 6-column grid on tablet & laptop (no sequence numbers) */}
          {groupedProducts.length === 0 ? (
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-10 text-center text-sm text-[#6B756D]">
              {tr(language, 'ບໍ່ພົບເມນູທີ່ຄົ້ນຫາ', 'No matching menu items')}
            </div>
          ) : (
            <div className="pos-catalog-scroll no-scrollbar md:max-h-[calc(100vh/var(--laptop-zoom,1)-14.5rem)] md:overflow-y-auto overscroll-contain">
              <div className="grid grid-cols-6 gap-1 sm:gap-1.5">
                {groupedProducts
                  .flatMap((grp) => grp.items)
                  .map(({ product: p }) => {
                    const titleText = language === 'lo' ? p.nameLo : p.name;
                    const hasLinkedMods = (p.modifierGroupIds || []).some((gid) =>
                      modifierGroups.some((g) => g.id === gid)
                    );
                      return (
                        <div
                          key={p.id}
                          className="bg-white border border-[#E5DFD3] rounded-lg sm:rounded-xl overflow-hidden flex flex-col hover:border-[#14532D]/50 transition group"
                        >
                          <button
                            type="button"
                            onClick={() => handleProductClick(p)}
                            className="text-left flex-1 flex flex-col cursor-pointer"
                          >
                            <div className="aspect-[4/3] w-full bg-[#FAF7F2] overflow-hidden relative">
                              {p.imageUrl ? (
                                <img
                                  src={p.imageUrl}
                                  alt={language === 'lo' ? p.nameLo : p.name}
                                  className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                                />
                              ) : (
                                <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[#B8AF9E]">
                                  {p.station === 'bar' ? (
                                    <Coffee className="w-4 h-4 sm:w-5 sm:h-5" />
                                  ) : (
                                    <UtensilsCrossed className="w-4 h-4 sm:w-5 sm:h-5" />
                                  )}
                                </div>
                              )}
                              {hasLinkedMods && (
                                <span
                                  className="absolute top-1 right-1 p-0.5 rounded-md bg-white/90 text-[#14532D] border border-[#E5DFD3] shadow-sm hidden sm:flex"
                                  title={tr(language, 'ມີຕົວເລືອກປັບແຕ່ງ', 'Has options')}
                                >
                                  <SlidersHorizontal className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>
                            <div className="p-1 sm:p-1.5 flex-1 flex flex-col justify-between w-full">
                              <div className="font-bold text-[8.5px] sm:text-[11px] text-[#1A241E] line-clamp-2 leading-tight sm:leading-snug">
                                {titleText}
                              </div>
                              <div className="font-mono-num text-[8.5px] sm:text-[11px] font-bold text-[#14532D] mt-0.5 truncate">
                                {formatDisp(p.price)}
                              </div>
                            </div>
                          </button>

                          <div className="px-1 sm:px-1.5 pb-1 pt-0.5 border-t border-[#F0EAE0] flex items-center justify-between gap-0.5 sm:gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenRecipe(p.id)}
                              className="inline-flex items-center gap-0.5 text-[8.5px] sm:text-[9.5px] font-semibold text-[#B45309] hover:underline cursor-pointer"
                              title={tr(language, 'ເບິ່ງສູດ', 'View Recipe')}
                            >
                              <BookOpen className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                              <span className="hidden 2xl:inline">{tr(language, 'ສູດ', 'Recipe')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleProductClick(p)}
                              className="inline-flex items-center gap-0.5 px-1 sm:px-1.5 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E5DFD3] text-[8.5px] sm:text-[9.5px] font-bold text-[#14532D] hover:bg-[#14532D] hover:text-white transition cursor-pointer"
                              title={tr(language, 'ເລືອກຕົວເລືອກ & ເພີ່ມ', 'Customize & add')}
                            >
                              <Plus className="w-2.5 h-2.5" />
                              <span>{tr(language, 'ສັ່ງ', 'Add')}</span>
                            </button>
                          </div>
                        </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Ticket & Unified Member Lookup Panel (Focused overlay on desktop/mobile when opened from Online Order card; slide-up drawer on mobile < md; sticky column on md+) */}
        {(!billCollapsed || mobileBillOpen || focusedBillOverlay) && (
          <div
            className={
              focusedBillOverlay
                ? 'fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 md:p-6'
                : mobileBillOpen
                ? 'pos-bill-col pos-bill-open fixed inset-0 z-40 bg-black/45 flex items-center justify-center p-3 sm:p-4 md:static md:inset-auto md:bg-transparent md:block md:p-0 md:col-span-5 lg:col-span-4 xl:col-span-4'
                : 'pos-bill-col hidden md:block md:col-span-5 lg:col-span-4 xl:col-span-4'
            }
            onClick={(e) => {
              if ((mobileBillOpen || focusedBillOverlay) && e.target === e.currentTarget) {
                setFocusedBillOverlay(false);
                setMobileBillOpen(false);
              }
            }}
          >
            <div
              ref={billPanelRef}
              className={
                focusedBillOverlay
                  ? 'bg-white border-2 border-[#14532D]/35 rounded-2xl p-4 sm:p-5 space-y-3 w-full max-w-[480px] max-h-[calc(76vh/var(--laptop-zoom,1))] overflow-y-auto overscroll-contain shadow-2xl transition-shadow'
                  : `pos-bill-card bg-white border border-[#E5DFD3] rounded-2xl p-3.5 sm:p-4 space-y-3 w-full max-w-[460px] max-h-[calc(74vh/var(--laptop-zoom,1))] overflow-y-auto md:max-w-none md:sticky md:top-16 md:max-h-[calc(100vh-5rem)] overscroll-contain shadow-2xl md:shadow-none transition-shadow ${
                      billHighlighted ? 'ring-2 ring-[#14532D] border-[#14532D]' : ''
                    } ${billCollapsed ? 'md:hidden' : ''}`
              }
            >
              {/* Mobile sheet grab handle */}
              <div className="pos-bill-grab md:hidden w-10 h-1 rounded-full bg-[#D8D1C3] mx-auto -mt-1 mb-1" />
            {/* Ticket Header */}
            <div className="pb-2.5 border-b border-[#F0EAE0] space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-white text-xs font-bold truncate max-w-full ${
                        isViewingCreditOrder
                          ? 'bg-rose-700'
                          : activeReservationForBill
                          ? 'bg-violet-700'
                          : 'bg-[#14532D]'
                      }`}
                    >
                      {isViewingCreditOrder ? (
                        <Wallet className="w-3 h-3 shrink-0" />
                      ) : activeReservationForBill ? (
                        <Calendar className="w-3 h-3 shrink-0" />
                      ) : (
                        <Receipt className="w-3 h-3 shrink-0" />
                      )}
                      {modeBadgeLabel}
                    </span>
                    {isViewingCreditOrder && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap bg-rose-100 text-rose-800 border-rose-300">
                        {tr(language, 'ບິນຕິດໜີ້', 'Credit Bill')}
                      </span>
                    )}
                    {activeReservationForBill && !isViewingCreditOrder && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap bg-violet-100 text-violet-900 border-violet-300">
                        {tr(language, 'ຈອງໂຕະ', 'Booking')} · {activeReservationForBill.reservationNumber}
                      </span>
                    )}
                    {activeOrder || linkedActiveOnlineOrder ? (
                      <>
                        <span className="font-mono-num text-[11px] font-semibold text-[#5C665E]">
                          {activeOrder?.orderNumber || linkedActiveOnlineOrder?.orderNumber}
                        </span>
                        {linkedActiveOnlineOrder && onlineKdsDoneForBill && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap bg-[#14532D] text-white border-[#14532D]">
                            <CheckCheck className="w-3 h-3 shrink-0" />
                            {tr(language, 'ແຕ່ງສຳເລັດ ✓', 'Cooked ✓')}
                          </span>
                        )}
                        {activeOrder?.isHeld && !isViewingCreditOrder && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap bg-amber-100 text-amber-900 border-amber-400">
                            ⏸ {tr(language, 'ພັກໄວ້', 'Held')}
                          </span>
                        )}
                      </>
                    ) : !activeReservationForBill ? (
                      <span className="text-[11px] font-semibold text-[#B45309]">
                        {tr(language, 'ບິນໃໝ່', 'New Bill')}
                      </span>
                    ) : null}
                  </div>

                  {ticketOpenedMs > 0 ? (
                    <div className="inline-flex items-center gap-1 text-[11px] font-mono-num text-[#B45309] font-semibold mt-1">
                      <Clock className="w-3 h-3" />
                      <span>
                        {orderType === 'dine_in' && (activeTable || activeOrder?.tableId)
                          ? tr(language, 'ເຂົ້າໂຕະ:', 'Seated:')
                          : tr(language, 'ເປີດບິນ:', 'Opened:')}{' '}
                        {formatTimeHHMM(ticketOpenedMs)} ({ticketElapsedMins}{' '}
                        {tr(language, 'ນາທີ', 'min')})
                      </span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#6B756D] mt-1">
                      {tr(language, 'ຍັງບໍ່ໄດ້ບັນທຶກເຂົ້າຄົວ', 'Not sent to kitchen yet')}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {focusedBillOverlay ? (
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedBillOverlay(false);
                        setMobileBillOpen(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#14532D]/30 bg-[#FAF7F2] text-[11px] font-bold text-[#14532D] hover:bg-emerald-50 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      {tr(language, 'ກັບໄປບັດອອນລາຍ', 'Back to Card')}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => resetBill()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[11px] font-bold text-[#14532D] hover:bg-[#EFE9DD] cursor-pointer"
                        title={tr(language, 'ສ້າງບິນໃໝ່', 'Start New Bill')}
                      >
                        <Plus className="w-3 h-3" />
                        {tr(language, 'ບິນໃໝ່', 'New')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBillCollapsed(true)}
                        className="pos-bill-hide-desktop hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[11px] font-semibold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
                        title={tr(language, 'ຊ່ອນບິນ', 'Hide Bill')}
                      >
                        <EyeOff className="w-3 h-3" />
                        {tr(language, 'ຊ່ອນບິນ', 'Hide')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileBillOpen(false)}
                        className="pos-bill-close-btn md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[11px] font-bold text-[#1A241E] hover:bg-[#EFE9DD] cursor-pointer"
                        aria-label={tr(language, 'ປິດໜ້າບິນ', 'Close Bill')}
                      >
                        <X className="w-3.5 h-3.5" />
                        {tr(language, 'ປິດ', 'Close')}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {canEditPos && !isViewingCreditOrder && (
                <div className="grid grid-cols-4 gap-1 w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setTableOpsInitialTab('split');
                      setTableOpsOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[10px] font-bold text-[#14532D] hover:bg-emerald-50 hover:border-[#14532D]/40 transition cursor-pointer whitespace-nowrap min-w-0 overflow-hidden"
                  >
                    <GitBranch className="w-3 h-3 shrink-0" />
                    <span className="truncate">{tr(language, 'ແຍກໂຕະ', 'Split')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTableOpsInitialTab('merge');
                      setTableOpsOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[10px] font-bold text-[#14532D] hover:bg-emerald-50 hover:border-[#14532D]/40 transition cursor-pointer whitespace-nowrap min-w-0 overflow-hidden"
                  >
                    <Merge className="w-3 h-3 shrink-0" />
                    <span className="truncate">{tr(language, 'ໂຮມໂຕະ', 'Merge')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTableOpsInitialTab('move');
                      setTableOpsOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[10px] font-bold text-[#14532D] hover:bg-emerald-50 hover:border-[#14532D]/40 transition cursor-pointer whitespace-nowrap min-w-0 overflow-hidden"
                  >
                    <ArrowRightLeft className="w-3 h-3 shrink-0" />
                    <span className="truncate">{tr(language, 'ຍ້າຍໂຕະ', 'Move')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTableOpsInitialTab('pay_other');
                      setTableOpsOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg border border-amber-300 bg-amber-50/80 text-[10px] font-bold text-[#92400E] hover:bg-amber-100 transition cursor-pointer whitespace-nowrap min-w-0 overflow-hidden"
                  >
                    <CreditCard className="w-3 h-3 shrink-0" />
                    <span className="truncate">{tr(language, 'ຈ່າຍໃຫ້ໂຕະອື່ນ', 'Pay Other')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Online Order Status Banner inside POS Bill (mirrors card ready status) */}
            {linkedActiveOnlineOrder && onlineKdsDoneForBill && (
              <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2 flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#14532D]">
                  <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                  {tr(language, 'ແຕ່ງສຳເລັດ ✓ · ພ້ອມຮັບ/ພ້ອມສົ່ງ', 'Cooked ✓ · Ready')}
                </span>
                <div className="flex items-center gap-1.5 text-[10px] font-bold">
                  <span
                    className={`px-1.5 py-0.5 rounded border ${
                      linkedActiveOnlineOrder.paymentStatus === 'verified'
                        ? 'bg-emerald-100 border-emerald-300 text-[#14532D]'
                        : 'bg-amber-50 border-amber-300 text-[#B45309]'
                    }`}
                  >
                    {linkedActiveOnlineOrder.paymentStatus === 'verified'
                      ? tr(language, 'ຮັບເງິນແລ້ວ ✓', 'Paid ✓')
                      : tr(language, 'ລໍຖ້າຮັບເງິນ', 'Unpaid')}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded border ${
                      linkedActiveOnlineOrder.handedOver
                        ? 'bg-emerald-100 border-emerald-300 text-[#14532D]'
                        : 'bg-amber-50 border-amber-300 text-[#B45309]'
                    }`}
                  >
                    {linkedActiveOnlineOrder.handedOver
                      ? tr(language, 'ຈັດສົ່ງແລ້ວ ✓', 'Delivered ✓')
                      : tr(language, 'ລໍຖ້າຈັດສົ່ງ', 'Not Delivered')}
                  </span>
                </div>
              </div>
            )}

            {/* Unified Customer Name & Phone + Live Member Detection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5 flex-wrap">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="text-[11px] font-bold text-[#3E4740] whitespace-nowrap">
                    {tr(language, 'ລູກຄ້າ / ຜູ້ຈອງ', 'Customer / Guest')}
                  </span>
                  <div
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border transition ${
                      guestCount > 1
                        ? 'border-amber-400 bg-amber-50 text-[#92400E]'
                        : 'border-emerald-300 bg-emerald-50/70 text-[#14532D]'
                    }`}
                  >
                    <Users className="w-3 h-3 shrink-0" />
                    <span className="text-[10px] font-bold whitespace-nowrap">
                      {tr(language, 'ຜູ້ນັ່ງຮ່ວມ', 'Guests')}
                    </span>
                    <button
                      type="button"
                      disabled={guestCount <= 1}
                      onClick={() => updateGuestCount(guestCount - 1)}
                      title={tr(language, 'ຫຼຸດຈຳນວນຄົນ', 'Decrease guests')}
                      className="w-5 h-5 inline-flex items-center justify-center rounded bg-white border border-current/25 hover:bg-white/80 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Minus className="w-2.5 h-2.5" />
                    </button>
                    <FormattedNumberInput
                      min={1}
                      max={40}
                      allowDecimal={false}
                      value={guestCount}
                      onChange={(v) => updateGuestCount(v || 1)}
                      className={`w-7 px-0.5 py-0.5 rounded bg-white border text-[11px] text-center font-mono-num font-extrabold focus:outline-none ${
                        guestCount > 1
                          ? 'border-amber-400 text-[#B45309] focus:border-[#92400E]'
                          : 'border-emerald-300 text-[#14532D] focus:border-[#14532D]'
                      }`}
                      title={tr(language, 'ຈຳນວນຜູ້ນັ່ງຮ່ວມ', 'Number of guests')}
                    />
                    <button
                      type="button"
                      disabled={guestCount >= 40}
                      onClick={() => updateGuestCount(guestCount + 1)}
                      title={tr(language, 'ເພີ່ມຈຳນວນຄົນ', 'Increase guests')}
                      className="w-5 h-5 inline-flex items-center justify-center rounded bg-white border border-current/25 hover:bg-white/80 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
                {selectedMember ? (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 border ${
                      !isMemberReturning(selectedMember)
                        ? 'bg-sky-100 border-sky-300 text-sky-900'
                        : 'bg-emerald-100 border-emerald-300 text-[#14532D]'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {!isMemberReturning(selectedMember)
                      ? tr(language, 'ສະມາຊິກໃໝ່', 'New Member')
                      : tr(language, 'ສະມາຊິກເກົ່າ', 'Returning Member')}
                  </span>
                ) : inlineEnrollOpen ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[10px] font-bold text-[#92400E] shrink-0">
                    <UserPlus className="w-3 h-3" />
                    {tr(language, 'ຮັບສະມາຊິກໃໝ່', 'Enrolling Member')}
                  </span>
                ) : matchingMembers.length > 0 ? (() => {
                  const allReturning = matchingMembers.every((m) => isMemberReturning(m));
                  const allNew = matchingMembers.every((m) => !isMemberReturning(m));
                  return (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 border ${
                        allNew
                          ? 'bg-sky-50 border-sky-300 text-sky-900'
                          : 'bg-emerald-50 border-emerald-300 text-[#14532D]'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-[#B45309]" />
                      {allReturning
                        ? tr(language, `ສະມາຊິກເກົ່າ (${matchingMembers.length})`, `Returning (${matchingMembers.length})`)
                        : allNew
                          ? tr(language, `ສະມາຊິກໃໝ່ (${matchingMembers.length})`, `New (${matchingMembers.length})`)
                          : tr(language, `ພົບສະມາຊິກ (${matchingMembers.length})`, `Members (${matchingMembers.length})`)}
                    </span>
                  );
                })() : hasCustomerLookupInput ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[10px] font-bold text-[#92400E] shrink-0">
                    {tr(language, 'ສະມາຊິກໃໝ່', 'New member')}
                  </span>
                ) : canEnrollMember ? (
                  <button
                    type="button"
                    onClick={openInlineEnroll}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-[#14532D] hover:underline cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-3 h-3" />
                    {tr(language, 'ຮັບສະມາຊິກໃໝ່', 'New Member')}
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-12 gap-1.5">
                <div className="col-span-7 relative flex items-center">
                  <User className="w-3.5 h-3.5 text-[#6B756D] absolute left-2 pointer-events-none" />
                  <input
                    autoComplete="off"
                    value={customerName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerName(val);
                      if (inlineEnrollOpen) {
                        setInlineEnrollName(val);
                      }
                      if (selectedMember && val.trim() !== selectedMember.name) {
                        const prevPhone = (selectedMember.phone || '').trim();
                        setSelectedMember(null);
                        setJustCreatedMemberId(null);
                        setPointsToRedeem(0);
                        // Clear stale member phone so typing a new guest's name never submits the old member's phone
                        if (prevPhone && customerPhone.trim() === prevPhone) {
                          setCustomerPhone('');
                          if (inlineEnrollOpen) setInlineEnrollPhone('');
                        }
                      }
                      if (!val.trim() && !customerPhone.trim()) {
                        setInlineEnrollOpen(false);
                      }
                    }}
                    placeholder={tr(language, 'ທ້າວ/ນາງ ຊື່...', 'Mr/Ms Name...')}
                    title={tr(
                      language,
                      'ພິມຊື່ (ເຊັ່ນ ນ້ອຍ, ທ້າວ ນ້ອຍ, ນາງ ນ້ອຍ, Mr/Ms) — ລະບົບຊອກດ້ວຍຊື່ເປັນຫຼັກ ແລະ ແຍກເພດໃຫ້',
                      'Type name (e.g. Noy, Mr Noy, Ms Noy) — searches by core name and distinguishes gender'
                    )}
                    className={`w-full pl-6 pr-2 py-2 rounded-xl border text-xs font-medium focus:outline-none ${
                      selectedMember
                        ? 'border-emerald-400 bg-emerald-50/50 text-[#14532D] font-bold'
                        : 'border-[#E5DFD3] bg-[#FAF7F2] focus:border-[#14532D]'
                    }`}
                  />
                </div>
                <div className="col-span-5 relative flex items-center">
                  <Phone className="w-3.5 h-3.5 text-[#6B756D] absolute left-2 pointer-events-none" />
                  <input
                    autoComplete="off"
                    value={customerPhone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerPhone(val);
                      if (inlineEnrollOpen) {
                        setInlineEnrollPhone(val);
                      }
                      if (selectedMember && val.trim() !== selectedMember.phone) {
                        setSelectedMember(null);
                        setJustCreatedMemberId(null);
                        setPointsToRedeem(0);
                      }
                      if (!val.trim() && !customerName.trim()) {
                        setInlineEnrollOpen(false);
                      }
                    }}
                    placeholder={tr(language, 'ເບີໂທ', 'Phone')}
                    className={`w-full pl-6 pr-2 py-2 rounded-xl border text-xs font-mono-num focus:outline-none ${
                      selectedMember
                        ? 'border-emerald-400 bg-emerald-50/50 text-[#14532D] font-bold'
                        : 'border-[#E5DFD3] bg-[#FAF7F2] focus:border-[#14532D]'
                    }`}
                  />
                </div>
              </div>

              {/* Contextual Member Status Bar */}
              {selectedMember ? (
                <div className="bg-emerald-50/85 border border-emerald-300 rounded-xl p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 inline-flex items-center gap-1 text-[11px] font-bold text-[#14532D] truncate">
                      <Sparkles className="w-3 h-3 text-[#B45309] shrink-0" />
                      <span className="truncate">
                        {!isMemberReturning(selectedMember)
                          ? tr(language, 'ສະມາຊິກໃໝ່', 'New Member')
                          : tr(language, 'ສະມາຊິກເກົ່າ', 'Returning Member')}{' '}
                        · {selectedMember.tier.toUpperCase()} ({memberDiscountPct}%{' '}
                        {tr(language, 'ຫຼຸດ', 'off')})
                        <span className="font-mono-num font-normal text-[#5C665E] ml-1">
                          · {selectedMember.visitCount || 0} {tr(language, 'ຄັ້ງ', 'visits')}
                        </span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const prevPhone = (selectedMember.phone || '').trim();
                        const prevName = (selectedMember.name || '').trim();
                        setSelectedMember(null);
                        setJustCreatedMemberId(null);
                        setPointsToRedeem(0);
                        if (customerName.trim() === prevName) setCustomerName('');
                        if (customerPhone.trim() === prevPhone) setCustomerPhone('');
                      }}
                      className="p-1 rounded-lg hover:bg-emerald-100 text-[#14532D] cursor-pointer shrink-0"
                      title={tr(language, 'ຖອດສະມາຊິກ', 'Detach member')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {!hasMemberGenderTitle(selectedMember.name) && (
                    <div className="flex items-center gap-1 flex-wrap bg-amber-50 border border-amber-300 rounded-lg px-2 py-1 text-[10px]">
                      <span className="font-bold text-[#92400E]">
                        {tr(language, 'ຍັງບໍ່ລະບຸເພດ:', 'Set title:')}
                      </span>
                      {canEditMember ? (
                        MEMBER_TITLE_OPTIONS.map((title) => (
                          <button
                            key={title}
                            type="button"
                            disabled={busy}
                            onClick={() => void handleQuickAssignSelectedMemberTitle(title)}
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition disabled:opacity-40 ${
                              title === 'ນາງ' || title === 'Ms'
                                ? 'bg-white border-rose-300 text-rose-800 hover:bg-rose-600 hover:text-white'
                                : 'bg-white border-sky-300 text-sky-900 hover:bg-sky-700 hover:text-white'
                            }`}
                          >
                            + {title}
                          </button>
                        ))
                      ) : (
                        <span className="text-[#92400E]">
                          {tr(language, 'ໃຫ້ແກ້ໄຂໃນໜ້າສະມາຊິກ', 'Edit in Members page')}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-emerald-200 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>
                        {selectedMember.id === justCreatedMemberId
                          ? tr(language, 'ຄະແນນເບື້ອງຕົ້ນ:', 'Initial pts:')
                          : tr(language, 'ຄະແນນ:', 'Points:')}{' '}
                        <strong className="font-mono-num text-[#14532D]">
                          {selectedMember.points.toLocaleString('en-US')} pts
                        </strong>
                      </span>
                      {loyalty.enabled && previewEarnPoints > 0 && (
                        <span className="text-[10px] font-mono-num font-bold text-[#B45309] bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                          {tr(
                            language,
                            `ບິນນີ້ +${previewEarnPoints} pts`,
                            `+${previewEarnPoints} pts this bill`
                          )}
                        </span>
                      )}
                    </div>
                    {maxRedeemablePoints >= loyalty.minRedeemPoints ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPointsToRedeem((p) =>
                            p > 0 ? 0 : Math.min(maxRedeemablePoints, selectedMember.points)
                          )
                        }
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          safePointsRedeemed > 0
                            ? 'bg-[#B45309] text-white border-[#B45309]'
                            : 'bg-white text-[#B45309] border-[#B45309]/40'
                        }`}
                      >
                        {safePointsRedeemed > 0
                          ? tr(language, `ໃຊ້ ${safePointsRedeemed} pts`, `Using ${safePointsRedeemed} pts`)
                          : tr(language, 'ໃຊ້ຄະແນນຫຼຸດ', 'Redeem Points')}
                      </button>
                    ) : (
                      <span className="text-[10px] text-[#5C665E]">
                        {tr(
                          language,
                          `ແລກຂັ້ນຕ່ຳ ${loyalty.minRedeemPoints} pts`,
                          `Min ${loyalty.minRedeemPoints} pts`
                        )}
                      </span>
                    )}
                  </div>
                  {selectedMember.id === justCreatedMemberId && loyalty.enabled && (
                    <div className="text-[10px] text-[#14532D] bg-white/80 border border-emerald-200 px-2 py-1 rounded-lg">
                      ★{' '}
                      {tr(
                        language,
                        `ເປີດລະບົບສະສົມຄະແນນແລ້ວ · ທຸກ ${loyalty.earnPerBaseAmount.toLocaleString('en-US')} ${baseCurrency} = 1 pt`,
                        `Points active · 1 pt per ${loyalty.earnPerBaseAmount.toLocaleString('en-US')} ${baseCurrency}`
                      )}
                    </div>
                  )}
                  {selectedMember.favoriteNote && (
                    <div className="text-[10px] text-[#92400E] bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg">
                      ★ {selectedMember.favoriteNote}
                    </div>
                  )}
                </div>
              ) : inlineEnrollOpen ? (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#92400E] truncate">
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      {tr(language, 'ສະມາຊິກໃໝ່ — ປ້ອນຊື່ & ເບີໂທ', 'New Member — Name & Phone')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setInlineEnrollOpen(false)}
                      className="p-1 rounded-lg bg-white border border-amber-300 text-[#92400E] hover:bg-amber-100 cursor-pointer shrink-0"
                      title={tr(language, 'ປິດ', 'Close')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-[10px] font-bold text-[#92400E]">
                        {tr(language, 'ຄຳນຳໜ້າ *:', 'Title *:')}
                      </span>
                      {MEMBER_TITLE_OPTIONS.map((title) => {
                        const active =
                          parseMemberName(inlineEnrollName).prefix.toLowerCase() ===
                          title.toLowerCase();
                        return (
                          <button
                            key={title}
                            type="button"
                            onClick={() => {
                              const next = applyMemberTitle(inlineEnrollName, title);
                              setInlineEnrollName(next);
                              setCustomerName(next);
                            }}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer transition ${
                              active
                                ? title === 'ນາງ' || title === 'Ms'
                                  ? 'bg-rose-600 border-rose-600 text-white'
                                  : 'bg-sky-700 border-sky-700 text-white'
                                : 'bg-white border-amber-300 text-[#78350F] hover:bg-amber-100'
                            }`}
                          >
                            {title}
                          </button>
                        );
                      })}
                      {!hasMemberGenderTitle(inlineEnrollName) && (
                        <span className="text-[10px] font-bold text-rose-700">
                          {tr(language, '← ບັງຄັບເລືອກ', '← required')}
                        </span>
                      )}
                    </div>
                    <input
                      autoComplete="off"
                      autoFocus={!inlineEnrollName.trim()}
                      value={inlineEnrollName}
                      onChange={(e) => {
                        setInlineEnrollName(e.target.value);
                        setCustomerName(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && inlineEnrollPhone.replace(/\D/g, '').length >= 4) {
                          e.preventDefault();
                          void enrollNewMember(inlineEnrollName, inlineEnrollPhone);
                        }
                      }}
                      placeholder={tr(
                        language,
                        'ເຊັ່ນ: ທ້າວ ນ້ອຍ, ນາງ ນ້ອຍ, Mr/Ms...',
                        'e.g. Mr Noy, Ms Noy...'
                      )}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-medium focus:outline-none focus:border-[#14532D]"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        autoComplete="off"
                        autoFocus={Boolean(inlineEnrollName.trim())}
                        value={inlineEnrollPhone}
                        onChange={(e) => {
                          setInlineEnrollPhone(e.target.value);
                          setCustomerPhone(e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void enrollNewMember(inlineEnrollName, inlineEnrollPhone);
                          }
                        }}
                        placeholder={tr(
                          language,
                          'ເບີໂທ (ເຊັ່ນ 020 55...)',
                          'Phone (e.g. 020 55...)'
                        )}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-mono-num focus:outline-none focus:border-[#14532D]"
                      />
                      <button
                        type="button"
                        disabled={
                          busy ||
                          !hasMemberGenderTitle(inlineEnrollName) ||
                          !stripHonorificPrefix(inlineEnrollName) ||
                          inlineEnrollPhone.replace(/\D/g, '').length < 4
                        }
                        onClick={() => void enrollNewMember(inlineEnrollName, inlineEnrollPhone)}
                        className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#114224] cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {tr(language, 'ກົດຮັບ', 'Enroll')}
                      </button>
                    </div>
                  </div>
                  <div className="text-[10px] text-[#14532D] font-medium">
                    ★{' '}
                    {tr(
                      language,
                      `ບັນທຶກເຂົ້າລະບົບ + ສະແດງໃນບິນທັນທີ (ຄະແນນເລີ່ມຕົ້ນ +${loyalty.welcomeBonusPoints} pts)`,
                      `Saves & shows on bill immediately (+${loyalty.welcomeBonusPoints} starter pts)`
                    )}
                  </div>
                </div>
              ) : matchingMembers.length > 0 ? (
                <div className="border border-emerald-300 bg-emerald-50/70 rounded-xl p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-bold text-[#14532D] truncate">
                      <Sparkles className="w-3 h-3 text-[#B45309] shrink-0" />
                      {tr(
                        language,
                        `ພົບສະມາຊິກ (${matchingMembers.length}) — ກົດເລືອກຊື່`,
                        `Members (${matchingMembers.length}) — click to select`
                      )}
                    </span>
                    {canEnrollMember && (
                      <button
                        type="button"
                        onClick={openInlineEnroll}
                        disabled={busy}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-[10px] font-bold text-[#14532D] hover:bg-emerald-100 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <UserPlus className="w-2.5 h-2.5" />
                        {tr(language, 'ຮັບສະມາຊິກໃໝ່', 'New')}
                      </button>
                    )}
                  </div>
                  <div className="bg-white border border-emerald-200 rounded-lg divide-y divide-[#F0EAE0] max-h-40 overflow-y-auto overscroll-contain">
                    {matchingMembers.map((m) => {
                      const returning = isMemberReturning(m);
                      const parsedM = parseMemberName(m.name);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedMember(m);
                            setJustCreatedMemberId(null);
                            setPointsToRedeem(0);
                            setInlineEnrollOpen(false);
                            setCustomerName(m.name);
                            setCustomerPhone(m.phone);
                            void syncMemberToActiveOrder(m);
                            void confirmOnlineOrderNameInPos(null, true);
                          }}
                          className="w-full px-2.5 py-1.5 text-left hover:bg-emerald-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 flex-wrap">
                              {parsedM.prefix ? (
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${getMemberTitleBadgeClass(parsedM.gender)}`}
                                >
                                  {parsedM.prefix}
                                </span>
                              ) : (
                                <span className="px-1 py-0.5 rounded border text-[9px] font-bold shrink-0 bg-amber-50 border-amber-300 text-[#92400E]">
                                  {tr(language, 'ບໍ່ລະບຸ', '?')}
                                </span>
                              )}
                              <span className="font-bold text-[#1A241E] truncate">
                                {parsedM.coreName || m.name}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                                  returning
                                    ? 'bg-emerald-100 text-[#14532D]'
                                    : 'bg-sky-100 text-sky-900'
                                }`}
                              >
                                {returning
                                  ? tr(language, 'ສະມາຊິກເກົ່າ', 'Returning')
                                  : tr(language, 'ສະມາຊິກໃໝ່', 'New')}
                              </span>
                            </div>
                            <div className="font-mono-num text-[10px] text-[#5C665E]">
                              {m.phone} · {m.visitCount || 0} {tr(language, 'ຄັ້ງ', 'visits')}
                            </div>
                          </div>
                          <div className="font-mono-num text-right shrink-0">
                            <div className="font-bold text-[#14532D] text-[11px]">{m.points} pts</div>
                            <div className="text-[9px] uppercase font-bold text-[#B45309]">{m.tier}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : isOnlyHonorificInput ? (
                <div className="px-2.5 py-1.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-[11px] text-[#5C665E]">
                  {tr(
                    language,
                    'ພິມຊື່ຕໍ່ທ້າຍ ເຊັ່ນ "ທ້າວ ນ້ອຍ" ຫຼື "ນາງ ນ້ອຍ"',
                    'Continue typing the name, e.g. "Mr Noy" or "Ms Noy"'
                  )}
                </div>
              ) : hasCustomerLookupInput ? (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#92400E] truncate">
                      {tr(language, 'ສະມາຊິກໃໝ່ · ຍັງບໍ່ມີໃນລະບົບ', 'New member · not registered yet')}
                    </span>
                    {canEnrollMember && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleInstantOrInlineEnrollMember}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#114224] cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <UserPlus className="w-3 h-3" />
                        {tr(language, 'ຮັບເປັນສະມາຊິກ', 'Enroll Member')}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="px-2.5 py-1 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-[10px] text-[#5C665E]">
                  {tr(
                    language,
                    'ພິມຊື່ (ເຊັ່ນ ນ້ອຍ / ທ້າວ ນ້ອຍ / ນາງ ນ້ອຍ) ຫຼື ເບີໂທ ເພື່ອກວດສະມາຊິກ',
                    'Type name (e.g. Noy / Mr Noy / Ms Noy) or phone to check member'
                  )}
                </div>
              )}
            </div>

            {/* Cart Line Items */}
            <div className="border-t border-[#E5DFD3] pt-3 space-y-2 max-h-60 overflow-y-auto overscroll-contain pr-1">
              {cart.length === 0 ? (
                <p className="text-xs text-[#6B756D] text-center py-6">
                  {tr(language, 'ແຕະເມນູທາງຊ້າຍເພື່ອເພີ່ມໃສ່ບິນ', 'Tap items on the left to add to bill')}
                </p>
              ) : (
                cart.map((item) => {
                  const sent = getSentQty(item);
                  const unsent = getUnsentQty(item);
                  const itemStage = getItemKdsStage(item, sent);
                  const itemStageMeta = KDS_STAGE_STYLE[itemStage];
                  return (
                    <div
                      key={item.lineId}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-[#F5F1E8] text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#1A241E] flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditCartItem(item)}
                            title={tr(language, 'ກົດເພື່ອປັບລົດຊາດ / ຕົວເລືອກ', 'Click to edit taste / modifiers')}
                            className="inline-flex items-center gap-1 text-left font-semibold text-[#1A241E] hover:text-[#14532D] hover:underline truncate max-w-full cursor-pointer group"
                          >
                            <span className="truncate">
                              {language === 'lo' ? item.nameLo : item.name}
                            </span>
                            <SlidersHorizontal className="w-2.5 h-2.5 shrink-0 text-[#8C8476] group-hover:text-[#14532D]" />
                          </button>
                          {sent > 0 && itemStage !== 'unsent' && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.2 rounded border whitespace-nowrap ${
                                linkedActiveOnlineOrder && (itemStage === 'ready' || itemStage === 'served')
                                  ? 'bg-emerald-100 text-[#14532D] border-emerald-400'
                                  : itemStageMeta.chipCls
                              }`}
                            >
                              {linkedActiveOnlineOrder && (itemStage === 'ready' || itemStage === 'served')
                                ? tr(language, 'ແຕ່ງສຳເລັດ ✓', 'Cooked ✓')
                                : language === 'lo'
                                ? itemStageMeta.lo
                                : itemStageMeta.en}
                            </span>
                          )}
                          {sent > 0 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-50 text-[#14532D] border border-emerald-200 whitespace-nowrap">
                              {tr(language, `ສົ່ງແລ້ວ ${sent}`, `Sent ${sent}`)}
                            </span>
                          )}
                          {unsent > 0 && sent > 0 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-50 text-[#B45309] border border-amber-300 whitespace-nowrap">
                              {tr(language, `+${unsent} ໃໝ່`, `+${unsent} new`)}
                            </span>
                          )}
                        </div>
                        {item.note && (
                          <div className="text-[11px] text-[#B45309] leading-snug break-words select-none pointer-events-none">
                            {item.note}
                          </div>
                        )}
                        <div className="font-mono-num text-[#14532D] font-semibold">
                          {formatDisp(item.lineTotal)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev
                                .map((x) => {
                                  if (x.lineId !== item.lineId) return x;
                                  const nextQty = x.qty - 1;
                                  const prevSent = getSentQty(x);
                                  const nextSent = Math.min(nextQty, prevSent);
                                  return {
                                    ...x,
                                    qty: nextQty,
                                    sentQty: nextSent,
                                    sentToKds: nextSent > 0,
                                    lineTotal: nextQty * x.unitPrice,
                                  };
                                })
                                .filter((x) => x.qty > 0)
                            )
                          }
                          className="w-6 h-6 rounded-lg border border-[#E5DFD3] flex items-center justify-center hover:bg-[#FAF7F2] cursor-pointer"
                        >
                          {item.qty === 1 ? (
                            <Trash2 className="w-3 h-3 text-red-600" />
                          ) : (
                            <Minus className="w-3 h-3" />
                          )}
                        </button>
                        <span className="font-mono-num w-5 text-center font-bold">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((x) =>
                                x.lineId === item.lineId
                                  ? { ...x, qty: x.qty + 1, lineTotal: (x.qty + 1) * x.unitPrice }
                                  : x
                              )
                            )
                          }
                          className="w-6 h-6 rounded-lg border border-[#E5DFD3] flex items-center justify-center hover:bg-[#FAF7F2] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Incoming Note (read-only if from online/reservation) & Promotions */}
            {cart.length > 0 && (billNote.trim() || activePosPromos.length > 0) && (
              <div className="space-y-2 border-t border-[#F0EAE0] pt-2.5 text-xs">
                {billNote.trim() && (
                  <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[11px] text-[#4B554E]">
                    <FileText className="w-3.5 h-3.5 text-[#14532D] shrink-0 mt-0.5" />
                    <span className="break-words">{billNote.trim()}</span>
                  </div>
                )}

                {activePosPromos.length > 0 && (
                  <div className="p-2 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                      <select
                        value={promoSelection}
                        onChange={(e) => {
                          setPromoSelection(e.target.value);
                          setCouponError(null);
                        }}
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[11px] font-semibold"
                      >
                        <option value="auto">
                          {tr(language, 'ໂປຣໂມຊັ້ນ: ອັດຕະໂນມັດ (ດີທີ່ສຸດ)', 'Promo: Best Auto')}
                        </option>
                        <option value="none">{tr(language, 'ບໍ່ໃຊ້ໂປຣໂມຊັ້ນ', 'No Promotion')}</option>
                        {activePosPromos.map((p) => (
                          <option key={p.id} value={p.id}>
                            {language === 'lo' ? p.nameLo : p.name}
                            {p.code ? ` (${p.code})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        value={couponCodeInput}
                        onChange={(e) => {
                          setCouponCodeInput(e.target.value.toUpperCase());
                          setCouponError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCouponCode();
                          }
                        }}
                        placeholder={tr(language, 'ລະຫັດຄູປອງ...', 'Coupon code...')}
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[11px] font-mono-num uppercase"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCouponCode}
                        className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[10px] font-bold hover:bg-[#166534] cursor-pointer shrink-0"
                      >
                        {tr(language, 'ໃຊ້', 'Apply')}
                      </button>
                    </div>
                    {couponError && (
                      <div className="text-[10px] font-semibold text-red-600">{couponError}</div>
                    )}
                    {promoSelection !== 'auto' &&
                      promoSelection !== 'none' &&
                      activePromoEval &&
                      !activePromoEval.eligible && (
                        <div className="text-[10px] font-medium text-amber-800">
                          {language === 'lo' ? activePromoEval.reasonLo : activePromoEval.reasonEn}
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}

            {/* Totals & Extra Discount (placed below Total Due) */}
            <div className="border-t border-[#E5DFD3] pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-[#5C665E]">
                <span>{tr(language, 'ລວມຍ່ອຍ', 'Subtotal')}</span>
                <span className="font-mono-num font-semibold">{formatDisp(subtotal)}</span>
              </div>
              {memberDiscountAmount > 0 && (
                <div className="flex justify-between text-[#14532D]">
                  <span>
                    {tr(
                      language,
                      `ສ່ວນຫຼຸດສະມາຊິກ (${memberDiscountPct}%)`,
                      `Member Tier (${memberDiscountPct}%)`
                    )}
                  </span>
                  <span className="font-mono-num font-semibold">
                    -{formatDisp(memberDiscountAmount)}
                  </span>
                </div>
              )}
              {promoDiscountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span className="truncate pr-2">
                    🎟 {effectivePromoName || tr(language, 'ໂປຣໂມຊັ້ນ', 'Promo')}
                    {effectivePromoCode ? ` (${effectivePromoCode})` : ''}
                  </span>
                  <span className="font-mono-num font-semibold shrink-0">
                    -{formatDisp(promoDiscountAmount)}
                  </span>
                </div>
              )}
              {pointsDiscountAmount > 0 && (
                <div className="flex justify-between text-[#B45309]">
                  <span>
                    {tr(
                      language,
                      `ຫຼຸດຈາກຄະແນນ (${safePointsRedeemed} pts)`,
                      `Points (${safePointsRedeemed} pts)`
                    )}
                  </span>
                  <span className="font-mono-num font-semibold">
                    -{formatDisp(pointsDiscountAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#5C665E]">
                <span>
                  {tr(
                    language,
                    `ຄ່າບໍລິການ (${settings?.serviceChargeRate || 0}%)`,
                    `Service Charge (${settings?.serviceChargeRate || 0}%)`
                  )}
                </span>
                <span className="font-mono-num font-semibold">{formatDisp(serviceAmt)}</span>
              </div>
              <div className="flex justify-between text-[#5C665E]">
                <span>
                  {tr(
                    language,
                    `ອາກອນ VAT (${settings?.taxRate || 0}%)`,
                    `VAT / Tax (${settings?.taxRate || 0}%)`
                  )}
                </span>
                <span className="font-mono-num font-semibold">{formatDisp(taxAmt)}</span>
              </div>
              <div className="flex justify-between items-center font-bold text-[#1A241E] pt-1.5 border-t border-dashed border-[#E5DFD3]">
                <span>{tr(language, 'ຍອດຕ້ອງຊຳລະ', 'Total Due')}</span>
                <span className="font-mono-num text-sm">
                  {formatDisp(totalBeforeExtraDiscount)}
                </span>
              </div>
              <div className="flex justify-between items-center text-[#5C665E]">
                <span>{tr(language, 'ສ່ວນຫຼຸດເພີ່ມ (₭)', 'Extra Discount (₭)')}</span>
                <FormattedNumberInput
                  min={0}
                  value={manualDiscount}
                  onChange={setManualDiscount}
                  className="w-24 px-2 py-1 rounded-lg border border-[#E5DFD3] text-right text-xs font-mono-num bg-[#FAF7F2]"
                />
              </div>
              <div className="flex justify-between items-center text-base font-bold text-[#1A241E] pt-2 border-t border-[#E5DFD3]">
                <span>{tr(language, 'ຍອດຈ່າຍຈິງ', 'Actual Payable')}</span>
                <span className="font-mono-num text-lg text-[#14532D]">
                  {formatDisp(netTotal)}
                </span>
              </div>
              {selectedMember && previewEarnPoints > 0 && (
                <div className="text-[11px] text-[#14532D] text-right font-semibold">
                  ★{' '}
                  {tr(
                    language,
                    `ບິນນີ້ຈະໄດ້ຮັບ +${previewEarnPoints} ຄະແນນ`,
                    `Will earn +${previewEarnPoints} pts`
                  )}
                </div>
              )}
            </div>

            {/* Action Buttons: Credit Repayment OR KDS & Checkout */}
            <div className="space-y-2 pt-1">
              {isViewingCreditOrder && activeOrder ? (
                <div className="space-y-2">
                  <div className="bg-rose-50/90 border border-rose-200 rounded-xl p-2.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold text-rose-800 inline-flex items-center gap-1">
                        <Wallet className="w-3.5 h-3.5" />
                        {activeOrder.creditDueDate
                          ? `${tr(language, 'ນັດຊຳລະ:', 'Due:')} ${formatIsoToDDMMYY(activeOrder.creditDueDate)}`
                          : tr(language, 'ສະຫຼຸບຍອດຕິດໜີ້', 'Credit Summary')}
                      </span>
                      {canEditPos && (
                        <button
                          type="button"
                          onClick={() => openEditCreditOrder(activeOrder)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white border border-rose-200 text-rose-700 text-[10px] font-bold hover:bg-rose-100 cursor-pointer"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                          {tr(language, 'ແກ້ໄຂ', 'Edit')}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="bg-white rounded-lg px-1.5 py-1 border border-rose-100">
                        <div className="text-[9px] text-[#6B756D]">{tr(language, 'ເຕັມ', 'Total')}</div>
                        <div className="font-mono-num font-semibold text-[11px]">
                          {formatDisp(activeOrder.netTotal)}
                        </div>
                      </div>
                      <div className="bg-emerald-50 rounded-lg px-1.5 py-1 border border-emerald-200/70">
                        <div className="text-[9px] text-[#14532D]">{tr(language, 'ຈ່າຍແລ້ວ', 'Paid')}</div>
                        <div className="font-mono-num font-semibold text-[11px] text-[#14532D]">
                          {formatDisp(activeOrder.paidAmount || 0)}
                        </div>
                      </div>
                      <div className="bg-rose-100 rounded-lg px-1.5 py-1 border border-rose-300">
                        <div className="text-[9px] text-rose-800 font-bold">{tr(language, 'ຄ້າງໜີ້', 'Due')}</div>
                        <div className="font-mono-num font-extrabold text-[11px] text-rose-700">
                          {formatDisp(activeOrder.dueAmount || 0)}
                        </div>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !canEditPos}
                    onClick={() => setRepayCreditTarget(activeOrder)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 disabled:opacity-45 cursor-pointer shadow-sm"
                  >
                    <Wallet className="w-4 h-4 shrink-0" />
                    {tr(language, 'ຮັບຊຳລະ / ຫັກລົບໜີ້', 'Pay / Deduct Debt')}
                  </button>
                </div>
              ) : (
                <>
                  {checkoutBlockReason && (
                    <div className="text-[11px] text-[#B45309] bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-center font-medium">
                      {checkoutBlockReason}
                    </div>
                  )}
                  {!checkoutBlockReason && hasAnyKdsCompleted && hasAnyKdsIncomplete && !linkedActiveOnlineOrder && (
                    <div className="text-[11px] text-[#14532D] bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-center font-medium">
                      {tr(
                        language,
                        'ມີເມນູແຕ່ງສຳເລັດແລ້ວ · ຍັງມີບາງລາຍການກຳລັງເຮັດໃນຄົວ/ບາ (ສາມາດເກັບເງິນກ່ອນໄດ້)',
                        'Some items are ready/served while others are still in KDS (early checkout enabled)'
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    {cart.length > 0 && !hasUnsentItems ? (
                      <button
                        type="button"
                        disabled
                        className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-bold cursor-default ${
                          linkedActiveOnlineOrder && onlineKdsDoneForBill
                            ? 'border-emerald-400 bg-emerald-100 text-[#14532D]'
                            : linkedActiveOnlineOrder && currentKdsStage === 'unsent'
                            ? 'border-amber-400 bg-amber-50 text-[#B45309]'
                            : kdsStageMeta.btnCls
                        }`}
                      >
                        {linkedActiveOnlineOrder && onlineKdsDoneForBill ? (
                          <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                        ) : currentKdsStage === 'preparing' ? (
                          <Flame className="w-3.5 h-3.5 shrink-0" />
                        ) : currentKdsStage === 'served' ? (
                          <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                        ) : currentKdsStage === 'ready' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {linkedActiveOnlineOrder && onlineKdsDoneForBill
                            ? tr(language, 'ແຕ່ງສຳເລັດ ✓', 'Cooked ✓')
                            : linkedActiveOnlineOrder && currentKdsStage === 'unsent'
                            ? tr(language, 'ລໍຖ້າຄົວ', 'Queued')
                            : language === 'lo'
                            ? kdsStageMeta.lo
                            : kdsStageMeta.en}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || cart.length === 0 || !canSendCurrentOrder}
                        onClick={handleSendToKitchen}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border border-[#14532D] text-[#14532D] text-xs font-bold hover:bg-[#14532D]/5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {editingOrderId && totalSentQty > 0
                            ? tr(language, `ສົ່ງເພີ່ມ (+${totalUnsentQty})`, `Send (+${totalUnsentQty})`)
                            : activeReservationForBill
                            ? tr(language, 'ສົ່ງຄົວ/ບາ · ເຂົ້າໂຕະ', 'Send KDS · Seat')
                            : tr(language, 'ສົ່ງຄົວ / ບາ', 'Send to KDS')}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!canCheckout}
                      onClick={() => openPaymentModal()}
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {canCheckout ? (
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {linkedActiveOnlineOrder
                          ? tr(language, 'ຮັບຊຳລະເງິນ', 'Collect Payment')
                          : tr(language, 'ເກັບເງິນ', 'Checkout')}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {(editingOrderId || cart.length > 0 || activeReservationForBill) && (
              <div className="flex flex-wrap justify-between items-center gap-2 text-xs pt-1.5 border-t border-[#F0EAE0]">
                <button
                  type="button"
                  onClick={() => {
                    if (isViewingCreditOrder && activeOrder) {
                      setReceiptOrder(activeOrder);
                      return;
                    }
                    const ord = editingOrderId ? orders.find((o) => o.id === editingOrderId) : undefined;
                    const tbl = selectedTableId
                      ? branchTables.find((t) => t.id === selectedTableId)
                      : undefined;
                    setReceiptOrder({
                      id: ord?.id || 'draft_preview',
                      orderNumber:
                        ord?.orderNumber ||
                        activeReservationForBill?.reservationNumber ||
                        tr(language, 'ຕົວຢ່າງ', 'DRAFT'),
                      branchId: ord?.branchId || activeBranchId,
                      source: ord?.source || 'pos',
                      orderType,
                      tableId: orderType === 'dine_in' ? selectedTableId || ord?.tableId : undefined,
                      tableName:
                        orderType === 'dine_in'
                          ? tbl
                            ? getTableLabel(tbl)
                            : ord?.tableName
                          : undefined,
                      guestCount,
                      items: cart,
                      currency: ord?.currency || baseCurrency,
                      exchangeRatesSnapshot: ord?.exchangeRatesSnapshot || rates,
                      subtotal,
                      discountAmount: appliedManualDiscount,
                      memberDiscountAmount,
                      promoId: effectivePromoId,
                      promoName: effectivePromoName,
                      promoCode: effectivePromoCode,
                      promoDiscountAmount,
                      note: billNote.trim() || ord?.note,
                      pointsRedeemed: safePointsRedeemed,
                      pointsDiscountAmount,
                      pointsEarned: previewEarnPoints,
                      serviceChargeAmount: serviceAmt,
                      taxAmount: taxAmt,
                      netTotal,
                      paidAmount: ord?.paidAmount || 0,
                      dueAmount: Math.max(0, netTotal - (ord?.paidAmount || 0)),
                      cogsCost: ord?.cogsCost || 0,
                      status: ord?.status || 'open',
                      paymentStatus: ord?.paymentStatus || 'unpaid',
                      createdByUid: ord?.createdByUid || userProfile?.uid || '',
                      memberId: selectedMember?.id,
                      memberName: selectedMember?.name,
                      memberTier: selectedMember?.tier,
                      customerName: selectedMember?.name || customerName.trim() || undefined,
                      customerPhone: selectedMember?.phone || customerPhone.trim() || undefined,
                      deliveryAddress: ord?.deliveryAddress,
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[#92400E] hover:text-[#78350F] font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {isViewingCreditOrder
                    ? tr(language, 'ພິມໃບແຈ້ງໜີ້', 'Print Invoice')
                    : tr(language, 'ໃບບິນຕົວຢ່າງ', 'Pre-Check')}
                </button>

                {!isViewingCreditOrder && cart.length > 0 && canSendCurrentOrder && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setHoldChoiceOpen(true)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 border border-rose-300 text-rose-800 font-bold text-[11px] hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                    title={tr(
                      language,
                      'ບັນທຶກຕິດໜີ້ (ປ່ອຍໂຕະອະນາໄມ) ຫຼື ພັກບິນຊົ່ວຄາວ',
                      'Record as Credit Bill (free table) or Park Draft'
                    )}
                  >
                    <PauseCircle className="w-3.5 h-3.5" />
                    {tr(language, 'ພັກ / ຕິດໜີ້', 'Hold / Credit')}
                  </button>
                )}

                {isViewingCreditOrder && (
                  <button
                    type="button"
                    onClick={() => resetBill()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] font-semibold text-[11px] hover:bg-[#EFE9DD] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    {tr(language, 'ບິນໃໝ່', 'New Bill')}
                  </button>
                )}

                {!isViewingCreditOrder && editingOrderId && canVoidPos && (
                  <button
                    type="button"
                    onClick={() =>
                      runWithPinCheck(
                        'void',
                        tr(
                          language,
                          `ຍົກເລີກບິນ ${activeOrder?.orderNumber || ''}`,
                          `Void Order ${activeOrder?.orderNumber || ''}`
                        ),
                        () => setVoidConfirmOpen(true)
                      )
                    }
                    className="text-red-600 hover:underline font-semibold cursor-pointer"
                  >
                    {tr(language, 'ຍົກເລີກບິນ', 'Void')}
                  </button>
                )}
              </div>
            )}
            </div>
          </div>
        )}
      </div>

      {/* Compact Floating Bill Button on Mobile/Phone so users can open the bill popup cleanly without a full-width bar */}
      {!mobileBillOpen && !focusedBillOverlay && (
        <div className="pos-mobile-bill-fab md:hidden fixed bottom-4 right-4 z-30 no-print">
          <button
            type="button"
            onClick={() => setMobileBillOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[#14532D] text-white shadow-xl border border-white/20 hover:bg-[#166534] active:scale-[0.98] transition cursor-pointer"
          >
            <div className="relative shrink-0">
              <Receipt className="w-4 h-4" />
              {totalCartItems > 0 && (
                <span className="absolute -top-2 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#B45309] text-white font-mono-num text-[9px] font-bold flex items-center justify-center border border-[#14532D]">
                  {totalCartItems}
                </span>
              )}
            </div>
            <span className="text-xs font-bold whitespace-nowrap">
              {activeOrder
                ? activeOrder.orderNumber
                : tr(language, 'ເບິ່ງບິນ', 'Bill')}
              {totalCartItems > 0 ? ` · ${formatDisp(netTotal)}` : ''}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white text-[#14532D] text-[10px] font-bold whitespace-nowrap">
              {tr(language, 'ເປີດ', 'Open')}
            </span>
          </button>
        </div>
      )}

      {/* Modifier / Customize & Add-to-Bill Modal */}
      {(() => {
        const linkedIds = modProduct
          ? (modProduct.modifierGroupIds || []).filter((gid) =>
              modifierGroups.some((g) => g.id === gid)
            )
          : [];
        const visibleGroups = modProduct
          ? showAllModGroups
            ? modifierGroups
            : linkedIds
                .map((gid) => modifierGroups.find((g) => g.id === gid))
                .filter((g): g is NonNullable<typeof g> => Boolean(g))
          : [];
        const extraDelta = visibleGroups.reduce((sum, grp) => {
          const picked = pickedMods[grp.id] || [];
          return (
            sum +
            picked.reduce(
              (s2, oid) => s2 + (grp.options.find((o) => o.id === oid)?.priceDelta || 0),
              0
            )
          );
        }, 0);
        const unitPreview = modProduct ? modProduct.price + extraDelta : 0;
        const totalPreview = unitPreview * Math.max(1, modQty);

        return (
          <DraggableModal
            open={Boolean(modProduct)}
            onClose={() => {
              setModProduct(null);
              setEditingLineId(null);
            }}
            storageKey="pos_modifiers"
            title={modProduct ? (language === 'lo' ? modProduct.nameLo : modProduct.name) : ''}
            subtitle={
              modProduct ? (
                <span className="inline-flex items-center gap-1.5 font-mono-num text-sm font-bold text-[#14532D]">
                  <span>{formatDisp(unitPreview)}</span>
                  {extraDelta > 0 && (
                    <span className="text-[11px] font-semibold text-[#B45309]">
                      (+{formatDisp(extraDelta)})
                    </span>
                  )}
                </span>
              ) : undefined
            }
          >
            {modProduct && (
              <div className="space-y-3.5">
                {/* Modifier Groups */}
                {visibleGroups.length > 0 && (
                  <div className="space-y-3 max-h-72 overflow-y-auto overscroll-contain pr-1">
                    {visibleGroups.map((grp) => {
                      const picked = pickedMods[grp.id] || [];
                      return (
                        <div key={grp.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#1A241E]">
                              {language === 'lo' ? grp.nameLo : grp.name}
                            </span>
                            <span className="text-[10px] text-[#6B756D]">
                              {grp.multiSelect
                                ? tr(language, 'ເລືອກໄດ້ຫຼາຍຢ່າງ', 'Multi-select')
                                : grp.required
                                ? tr(language, 'ເລືອກ 1 (ບັງຄັບ)', 'Required')
                                : tr(language, 'ເລືອກ 1', 'Optional')}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {grp.options.map((opt) => {
                              const active = picked.includes(opt.id);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    setPickedMods((prev) => {
                                      const cur = prev[grp.id] || [];
                                      if (grp.multiSelect) {
                                        return {
                                          ...prev,
                                          [grp.id]: cur.includes(opt.id)
                                            ? cur.filter((x) => x !== opt.id)
                                            : [...cur, opt.id],
                                        };
                                      }
                                      if (!grp.required && cur.includes(opt.id)) {
                                        return { ...prev, [grp.id]: [] };
                                      }
                                      return { ...prev, [grp.id]: [opt.id] };
                                    });
                                  }}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs leading-tight whitespace-nowrap transition cursor-pointer ${
                                    active
                                      ? 'border-[#14532D] bg-[#14532D]/10 text-[#14532D] font-bold'
                                      : 'border-[#E5DFD3] bg-white text-[#4B554E] hover:bg-[#FAF7F2]'
                                  }`}
                                >
                                  <span>{language === 'lo' ? opt.nameLo : opt.name}</span>
                                  {opt.priceDelta > 0 && (
                                    <span className="font-mono-num text-[11px] font-semibold text-[#B45309]">
                                      +{formatDisp(opt.priceDelta)}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {linkedIds.length > 0 && modifierGroups.length > linkedIds.length && (
                  <button
                    type="button"
                    onClick={() => setShowAllModGroups((v) => !v)}
                    className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                  >
                    {showAllModGroups
                      ? tr(language, '− ສະແດງສະເພາະຕົວເລືອກຂອງເມນູນີ້', '− Show linked options only')
                      : tr(language, '+ ສະແດງຕົວເລືອກປັບແຕ່ງທັງໝົດຂອງຮ້ານ', '+ Show all store options')}
                  </button>
                )}

                {/* Special Kitchen / Bar Note */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1A241E]">
                    {tr(language, 'ໝາຍເຫດພິເສດ (ຄົວ / ບາ)', 'Special Note (optional)')}
                  </label>
                  <input
                    value={modCustomNote}
                    onChange={(e) => setModCustomNote(e.target.value)}
                    placeholder={tr(
                      language,
                      'ເຊັ່ນ: ຫວານໜ້ອຍ, ບໍ່ເພັດ, ແຍກນ້ຳກ້ອນ, ບໍ່ໃສ່ຜັກ...',
                      'e.g. less sweet, no spicy, ice on side...'
                    )}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white focus:outline-none focus:border-[#14532D]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {(modProduct.station === 'bar'
                      ? [
                          { lo: 'ຫວານໜ້ອຍ', en: 'Less sweet' },
                          { lo: 'ບໍ່ຫວານ', en: 'No sugar' },
                          { lo: 'ນ້ຳກ້ອນໜ້ອຍ', en: 'Less ice' },
                          { lo: 'ແຍກນ້ຳກ້ອນ', en: 'Ice on side' },
                        ]
                      : [
                          { lo: 'ບໍ່ເພັດ', en: 'Not spicy' },
                          { lo: 'ເພັດໜ້ອຍ', en: 'Mild spicy' },
                          { lo: 'ບໍ່ໃສ່ຜັກ', en: 'No veggies' },
                          { lo: 'ບໍ່ໃສ່ແປ້ງນົວ', en: 'No MSG' },
                        ]
                    ).map((chip) => {
                      const label = language === 'lo' ? chip.lo : chip.en;
                      return (
                        <button
                          key={chip.en}
                          type="button"
                          onClick={() =>
                            setModCustomNote((prev) =>
                              prev.includes(label) ? prev : prev ? `${prev}, ${label}` : label
                            )
                          }
                          className="px-2 py-0.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[11px] text-[#5C665E] hover:bg-[#EFE9DD] cursor-pointer"
                        >
                          + {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={confirmModSelection}
                  className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#114224] cursor-pointer"
                >
                  {editingLineId
                    ? tr(
                        language,
                        `ບັນທຶກການປ່ຽນແປງ · ${formatDisp(totalPreview)}`,
                        `Save Changes · ${formatDisp(totalPreview)}`
                      )
                    : tr(
                        language,
                        `ເພີ່ມໃສ່ບິນ · ${formatDisp(totalPreview)}`,
                        `Add to Bill · ${formatDisp(totalPreview)}`
                      )}
                </button>
              </div>
            )}
          </DraggableModal>
        );
      })()}

      {/* Quick Register Member Modal */}
      <DraggableModal
        open={quickMemberOpen}
        onClose={() => setQuickMemberOpen(false)}
        storageKey="pos_quick_member"
        title={tr(language, 'ສະໝັກສະມາຊິກໃໝ່ດ່ວນ', 'Quick Member Registration')}
      >
        <form onSubmit={handleQuickCreateMember} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <label className="text-xs font-semibold">
                {tr(language, 'ຄຳນຳໜ້າ * (ບັງຄັບ) & ຊື່ລູກຄ້າ *', 'Title * (required) & Name *')}
              </label>
              <div className="inline-flex items-center gap-1">
                {MEMBER_TITLE_OPTIONS.map((title) => {
                  const active =
                    parseMemberName(qmName).prefix.toLowerCase() === title.toLowerCase();
                  return (
                    <button
                      key={title}
                      type="button"
                      onClick={() => setQmName((prev) => applyMemberTitle(prev, title))}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-bold cursor-pointer transition ${
                        active
                          ? title === 'ນາງ' || title === 'Ms'
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : 'bg-sky-700 border-sky-700 text-white'
                          : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#4B554E] hover:bg-[#EFE9DD]'
                      }`}
                    >
                      {title}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              required
              value={qmName}
              onChange={(e) => setQmName(e.target.value)}
              placeholder={tr(language, 'ຕົວຢ່າງ: ທ້າວ ນ້ອຍ, ນາງ ນ້ອຍ', 'e.g. Mr Noy, Ms Noy')}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
            />
            {!hasMemberGenderTitle(qmName) && (
              <p className="text-[11px] font-semibold text-amber-700 mt-1">
                {tr(
                  language,
                  '⚠️ ກະລຸນາກົດເລືອກ ຫຼື ພິມຄຳນຳໜ້າ (ທ້າວ / ນາງ / Mr / Ms) ກ່ອນບັນທຶກ',
                  '⚠️ Please select or type a title (ທ້າວ / ນາງ / Mr / Ms) first'
                )}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              {tr(language, 'ເບີໂທ *', 'Phone Number *')}
            </label>
            <input
              required
              minLength={4}
              value={qmPhone}
              onChange={(e) => setQmPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
              placeholder="020 55..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              {tr(language, 'ເມນູທີ່ມັກ / ໝາຍເຫດ', 'Favorite Order / Note')}
            </label>
            <input
              value={qmNote}
              onChange={(e) => setQmNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              placeholder={tr(language, 'ຕົວຢ່າງ: ລາເຕ້ຫວານ 50%', 'e.g. Iced Latte 50% sweet')}
            />
          </div>
          <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-xs text-[#14532D]">
            ★{' '}
            {tr(
              language,
              `ຮັບຄະແນນຕ້ອນຮັບທັນທີ +${loyalty.welcomeBonusPoints} ຄະແນນ`,
              `Includes +${loyalty.welcomeBonusPoints} welcome points`
            )}
          </div>
          <button
            type="submit"
            disabled={
              busy ||
              !hasMemberGenderTitle(qmName) ||
              !parseMemberName(qmName).coreName ||
              qmPhone.replace(/\D/g, '').length < 4
            }
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {tr(language, 'ບັນທຶກ & ແນບໃສ່ບິນ', 'Save & Attach to Bill')}
          </button>
        </form>
      </DraggableModal>

      {/* Payment Modal (supports standard checkout, pay-for-other-tables, and credit/debt ledger) */}
      <DraggableModal
        open={payModalOpen}
        onClose={() => {
          setPayModalOpen(false);
          setPayError(null);
        }}
        storageKey="pos_payment"
        title={tr(language, 'ຊຳລະເງິນ · Checkout', 'Collect Payment')}
      >
        <form onSubmit={handleConfirmPayment} className="space-y-3.5">
          {/* Mode Toggle: Pay Now vs Credit / Debt */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EFE9DD] text-xs font-bold">
            <button
              type="button"
              disabled={!canCheckout || !editingOrderId}
              onClick={() => {
                setPayIsCredit(false);
                setPayError(null);
              }}
              className={`py-2 rounded-lg transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                !payIsCredit ? 'bg-[#14532D] text-white shadow-sm' : 'text-[#4B554E]'
              }`}
            >
              {tr(language, 'ຊຳລະທັນທີ', 'Pay Now')}
            </button>
            <button
              type="button"
              disabled={isOnlineAlreadyPaid}
              onClick={() => {
                setPayIsCredit(true);
                setExtraOrderIdsToPay([]);
                setCreditDeposit(0);
                setPayError(null);
              }}
              className={`py-2 rounded-lg transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                payIsCredit ? 'bg-rose-700 text-white shadow-sm' : 'text-[#4B554E]'
              }`}
            >
              {tr(language, 'ຕິດໜີ້ / ຄ້າງຊຳລະ', 'Credit / Debt')}
            </button>
          </div>

          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5 space-y-2">
            {(selectedMember || customerName.trim() || customerPhone.trim()) && (
              <div className="flex items-center justify-between gap-2 text-xs pb-2 border-b border-[#E5DFD3]">
                <span className="text-[#5C665E] font-medium">
                  {selectedMember
                    ? tr(language, 'ສະມາຊິກ', 'Member')
                    : tr(language, 'ລູກຄ້າ', 'Customer')}
                </span>
                <span className="font-bold text-[#14532D] truncate">
                  {selectedMember?.name || customerName.trim()}
                  {(selectedMember?.name || customerName.trim()) &&
                  (selectedMember?.phone || customerPhone.trim())
                    ? ' · '
                    : ''}
                  <span className="font-mono-num">
                    {selectedMember?.phone || customerPhone.trim()}
                  </span>
                </span>
              </div>
            )}
            <div className="space-y-1 text-xs text-[#4B554E] border-b border-[#E5DFD3] pb-2">
              <div className="flex justify-between">
                <span>{tr(language, 'ລວມຍ່ອຍ', 'Subtotal')}</span>
                <span className="font-mono-num font-semibold">{formatDisp(subtotal)}</span>
              </div>
              {memberDiscountAmount + promoDiscountAmount + pointsDiscountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>{tr(language, 'ສ່ວນຫຼຸດສະມາຊິກ / ໂປຣໂມຊັ້ນ', 'Member / Promo Discount')}</span>
                  <span className="font-mono-num font-semibold">
                    -{formatDisp(memberDiscountAmount + promoDiscountAmount + pointsDiscountAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>
                  {tr(
                    language,
                    `ຄ່າບໍລິການ (${settings?.serviceChargeRate || 0}%)`,
                    `Service Charge (${settings?.serviceChargeRate || 0}%)`
                  )}
                </span>
                <span className="font-mono-num font-semibold">{formatDisp(serviceAmt)}</span>
              </div>
              <div className="flex justify-between">
                <span>
                  {tr(
                    language,
                    `ອາກອນ VAT (${settings?.taxRate || 0}%)`,
                    `VAT / Tax (${settings?.taxRate || 0}%)`
                  )}
                </span>
                <span className="font-mono-num font-semibold">{formatDisp(taxAmt)}</span>
              </div>
              <div className="flex justify-between font-bold text-[#1A241E] pt-1 border-t border-dashed border-[#E5DFD3]">
                <span>{tr(language, 'ຍອດຕ້ອງຊຳລະ', 'Total Due')}</span>
                <span className="font-mono-num">{formatDisp(totalBeforeExtraDiscount)}</span>
              </div>
              {appliedManualDiscount > 0 && (
                <div className="flex justify-between text-[#B45309] font-semibold">
                  <span>{tr(language, 'ສ່ວນຫຼຸດເພີ່ມ', 'Extra Discount')}</span>
                  <span className="font-mono-num">-{formatDisp(appliedManualDiscount)}</span>
                </div>
              )}
              {extraTablesDueBase > 0 && (
                <div className="flex justify-between text-[#14532D] font-semibold">
                  <span>
                    {tr(
                      language,
                      `+ ຈ່າຍແທນໂຕະອື່ນ (${extraOrderIdsToPay.length})`,
                      `+ Other table(s) (${extraOrderIdsToPay.length})`
                    )}
                  </span>
                  <span className="font-mono-num">+{formatDisp(extraTablesDueBase)}</span>
                </div>
              )}
            </div>
            <div className="text-center">
              <div className="text-xs text-[#5C665E]">
                {payIsCredit
                  ? tr(language, 'ຍອດບິນທັງໝົດ (ຕິດໜີ້)', 'Total Bill Amount (Credit)')
                  : appliedManualDiscount > 0
                  ? tr(language, 'ຍອດຈ່າຍຈິງ (ຢືນຢັນຮັບເງິນ)', 'Actual Payable (Confirm Payment)')
                  : tr(language, 'ຍອດທີ່ຕ້ອງຊຳລະ', 'Total Amount Due')}
              </div>
              <div className={`font-mono-num text-2xl font-bold mt-0.5 ${payIsCredit ? 'text-rose-700' : 'text-[#14532D]'}`}>
                {formatMoney(dueInPayCurrency, payCurrency)}
              </div>
            </div>
          </div>

          {/* Pay for Other Table(s) selector (available for both dine-in & counter checkout) */}
          {!payIsCredit && otherOpenDineInOrders.length > 0 && (
            <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-1.5 text-xs">
              <div className="font-bold text-[#14532D]">
                {tr(language, 'ຈ່າຍລວມໃຫ້ໂຕະອື່ນ (ຖ້າມີ):', 'Pay for other open table(s):')}
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {otherOpenDineInOrders.map((eo) => {
                  const checked = extraOrderIdsToPay.includes(eo.id);
                  return (
                    <button
                      key={eo.id}
                      type="button"
                      onClick={() => {
                        setExtraOrderIdsToPay((prev) => {
                          const next = checked ? prev.filter((x) => x !== eo.id) : [...prev, eo.id];
                          const nextExtra = next.reduce((s, id) => {
                            const found = otherOpenDineInOrders.find((x) => x.id === id);
                            return s + (found ? Math.max(0, found.dueAmount) : 0);
                          }, 0);
                          setCashTendered(convertFromBase(netTotal + nextExtra, payCurrency, rates, baseCurrency));
                          return next;
                        });
                      }}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        checked
                          ? 'bg-[#14532D] text-white border-[#14532D]'
                          : 'bg-white text-[#1A241E] border-[#E5DFD3]'
                      }`}
                    >
                      {checked ? '✓ ' : '+ '}
                      {eo.tableName || eo.orderNumber} ({formatDisp(eo.dueAmount)})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {payIsCredit && (
            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2.5 text-xs">
              {!selectedMember && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1 text-rose-900">
                      {tr(language, 'ຊື່ລູກຄ້າຕິດໜີ້ *', 'Customer Name *')}
                    </label>
                    <input
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder={tr(language, 'ປ້ອນຊື່ລູກຄ້າ...', 'Enter name...')}
                      className="w-full px-2.5 py-2 rounded-xl border border-rose-300 bg-white font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-rose-900">
                      {tr(language, 'ເບີໂທຕິດຕໍ່', 'Phone')}
                    </label>
                    <input
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="020 ..."
                      className="w-full px-2.5 py-2 rounded-xl border border-rose-200 bg-white font-mono-num"
                    />
                  </div>
                </div>
              )}
              {!selectedMember && !customerName.trim() && !customerPhone.trim() && (
                <div className="text-rose-700 font-bold text-[11px]">
                  ⚠ {tr(language, 'ກະລຸນາປ້ອນຊື່ ຫຼື ເບີໂທລູກຄ້າດ້ານເທິງກ່ອນບັນທຶກຕິດໜີ້', 'Please enter customer name or phone above.')}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, `ມັດຈຳ/ຈ່າຍກ່ອນ (${payCurrency})`, `Deposit now (${payCurrency})`)}
                  </label>
                  <FormattedNumberInput
                    min={0}
                    value={creditDeposit}
                    onChange={(v) => setCreditDeposit(Math.max(0, v))}
                    className="w-full px-2.5 py-2 rounded-xl border border-rose-200 bg-white font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ວັນນັດຊຳລະໜີ້', 'Due Date')}
                  </label>
                  <input
                    type="date"
                    value={creditDueDate}
                    onChange={(e) => setCreditDueDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-rose-200 bg-white font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1 text-rose-900">
                  {tr(
                    language,
                    'ໝາຍເຫດບິນຕິດໜີ້ (ເຫດຜົນທີ່ຍັງບໍ່ທັນຈ່າຍ)',
                    'Credit Note / Reason Unpaid'
                  )}
                </label>
                <textarea
                  rows={2}
                  value={creditNote}
                  onChange={(e) => setCreditNote(e.target.value)}
                  placeholder={tr(
                    language,
                    'ເຊັ່ນ: ລູກຄ້າລືມເອົາກະເປົາເງິນມາ, ນັດໂອນຈ່າຍວັນສຸກ, ລໍຖ້າເບີກບິນບໍລິສັດ...',
                    'e.g. Forgot wallet, paying Friday, awaiting corporate approval...'
                  )}
                  className="w-full px-2.5 py-2 rounded-xl border border-rose-200 bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-white/85 border border-rose-200 text-[11px] text-[#3E4740]">
                ✓{' '}
                {orderType === 'dine_in' && (selectedTableId || activeOrder?.tableId)
                  ? tr(
                      language,
                      'ຫຼັງບັນທຶກ: ບິນຈະເກັບໄວ້ແຖບ "ບິນຕິດໜີ້" & "ການເງິນ → ໜີ້ຄ້າງຊຳລະ", ໂຕະຈະປ່ຽນເປັນ "ກຳລັງອະນາໄມ" ເພື່ອຮັບແຂກໃໝ່ຕໍ່.',
                      'After saving: bill is stored in Credit tab & Finance → Credit Ledger, and this table moves to Cleaning.'
                    )
                  : tr(
                      language,
                      'ຫຼັງບັນທຶກ: ບິນຈະເກັບໄວ້ແຖບ "ບິນຕິດໜີ້" (POS) ແລະ "ການເງິນ → ໜີ້ຄ້າງຊຳລະ" ເພື່ອຫັກລົບເມື່ອລູກຄ້າມາຈ່າຍ.',
                      'After saving: bill is stored in Credit tab (POS) & Finance → Credit Ledger for future repayment deduction.'
                    )}
              </div>
            </div>
          )}

          {(!payIsCredit || creditDeposit > 0) && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {(['cash', 'qr', 'bank_transfer'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setPayMethod(m);
                      const match = branchAccounts.find((a) =>
                        m === 'cash' ? a.type === 'cash_drawer' : a.type === m
                      );
                      if (match) setPayAccountId(match.id);
                    }}
                    className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      payMethod === m ? 'bg-[#14532D] text-white border-[#14532D]' : 'border-[#E5DFD3]'
                    }`}
                  >
                    {m === 'cash'
                      ? tr(language, 'ເງິນສົດ', 'Cash')
                      : m === 'qr'
                      ? 'BCEL QR'
                      : tr(language, 'ໂອນທະນາຄານ', 'Bank')}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {tr(language, 'ສະກຸນເງິນ', 'Currency')}
                  </label>
                  <select
                    value={payCurrency}
                    onChange={(e) => {
                      const nextCur = e.target.value as CurrencyCode;
                      setPayCurrency(nextCur);
                      setCashTendered(convertFromBase(combinedNetDueBase, nextCur, rates, baseCurrency));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num bg-white"
                  >
                    <option value="LAK">LAK (₭)</option>
                    <option value="THB">THB (฿)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {tr(language, 'ບັນຊີຮັບເງິນ', 'Account')}
                  </label>
                  <select
                    value={payAccountId}
                    onChange={(e) => setPayAccountId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-white"
                  >
                    {branchAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {language === 'lo' ? a.nameLo : a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!payIsCredit && payMethod === 'cash' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold">
                    {tr(language, 'ຮັບເງິນສົດມາ', 'Cash Tendered')}
                  </label>
                  <FormattedNumberInput
                    value={cashTendered}
                    onChange={setCashTendered}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5DFD3] text-base font-bold"
                  />
                  <div className="flex justify-between text-xs font-semibold pt-1">
                    <span>{tr(language, 'ເງິນທອນ', 'Change')}</span>
                    <span className="font-mono-num text-[#B45309]">
                      {formatMoney(changeAmt, payCurrency)}
                    </span>
                  </div>
                </div>
              ) : payMethod !== 'cash' ? (
                <div className="space-y-2">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="block text-xs font-semibold mb-1">
                        {tr(language, 'ເລກອ້າງອີງ (Ref)', 'Transfer Reference')}
                      </label>
                      <input
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
                      />
                    </div>
                    <input
                      ref={slipInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleVerifySlipFile(f);
                      }}
                    />
                    <button
                      type="button"
                      disabled={slipChecking}
                      onClick={() => slipInputRef.current?.click()}
                      className="px-3 py-2 rounded-xl border border-[#14532D]/40 bg-emerald-50 text-[#14532D] text-xs font-bold hover:bg-emerald-100 whitespace-nowrap flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {slipChecking
                          ? tr(language, 'ກຳລັງກວດ...', 'Checking...')
                          : tr(language, 'ກວດສະລິບ AI (ຟຣີ)', 'AI Slip Check')}
                      </span>
                    </button>
                  </div>

                  {slipResult && (
                    <div
                      className={`rounded-xl px-3 py-2 text-xs font-semibold border ${
                        slipResult.isValidSlip && slipResult.matchesExpected
                          ? 'bg-emerald-50 border-emerald-300 text-[#14532D]'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          {slipResult.isValidSlip && slipResult.matchesExpected ? '✅' : '⚠️'}{' '}
                          {slipResult.bankName || 'Bank'} ·{' '}
                          {Number(slipResult.amount || 0).toLocaleString()} {slipResult.currency}
                        </span>
                        {slipResult.matchesExpected && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                            ຍອດກົງກັນ
                          </span>
                        )}
                      </div>
                      {slipResult.summaryLo && (
                        <div className="text-[11px] mt-0.5 opacity-90">{slipResult.summaryLo}</div>
                      )}
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}

          {payError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-3 py-2 text-xs font-semibold leading-relaxed"
            >
              {payError}
            </div>
          )}

          <button
            type="submit"
            disabled={
              busy ||
              (payIsCredit && !selectedMember && !customerName.trim() && !customerPhone.trim())
            }
            className={`w-full py-3 rounded-xl text-white text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
              payIsCredit
                ? 'bg-rose-700 hover:bg-rose-800'
                : 'bg-[#14532D] hover:bg-[#114224]'
            }`}
          >
            {busy
              ? tr(language, 'ກຳລັງບັນທຶກ...', 'Processing...')
              : payIsCredit
                ? orderType === 'dine_in' && (selectedTableId || activeOrder?.tableId)
                  ? tr(
                      language,
                      'ຢືນຢັນຕິດໜີ້ & ປ່ອຍໂຕະອະນາໄມ',
                      'Record Credit & Move Table to Cleaning'
                    )
                  : tr(
                      language,
                      'ຢືນຢັນບັນທຶກຕິດໜີ້ & ອອກໃບແຈ້ງໜີ້',
                      'Record Credit Bill & Print Invoice'
                    )
                : extraOrderIdsToPay.length > 0
                  ? tr(
                      language,
                      `ຢືນຢັນຮັບເງິນລວມ (${extraOrderIdsToPay.length + 1} ໂຕະ)`,
                      `Pay Combined (${extraOrderIdsToPay.length + 1} tables)`
                    )
                  : tr(language, 'ຢືນຢັນຮັບເງິນ & ປິດບິນ', 'Complete Payment')}
          </button>
        </form>
      </DraggableModal>

      {/* Daily Bills Summary & History Modal */}
      <DraggableModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        storageKey="pos_history"
        title={tr(language, 'ເບິ່ງບິນລວມທັງໝົດ', 'Daily Bills Summary')}
        subtitle={tr(
          language,
          'ສະຫຼຸບຈຳນວນບິນ ແລະ ຍອດເງິນແຕ່ລະປະເພດ (ຮັບເງິນແລ້ວ, ກຳລັງນັ່ງ, ສັ່ງຈອງ, ຕິດໜີ້, ຍົກເລີກ)',
          'Summary of counts and totals across Paid, Open/Seated, Reservations, Credit, and Cancelled bills'
        )}
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-[#5C665E] mb-1">
                {tr(language, 'ວັນທີ', 'Date')}
              </label>
              <input
                type="date"
                value={histDate}
                onChange={(e) => {
                  setHistDate(e.target.value);
                  if (e.target.value) setHistMonth('');
                }}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#5C665E] mb-1">
                {tr(language, 'ເດືອນ', 'Month')}
              </label>
              <input
                type="month"
                value={histMonth}
                onChange={(e) => {
                  setHistMonth(e.target.value);
                  if (e.target.value) setHistDate('');
                }}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#5C665E] mb-1">
                {tr(language, 'ປະເພດບິນ', 'Bill Type')}
              </label>
              <select
                value={histStatus}
                onChange={(e) =>
                  setHistStatus(
                    e.target.value as
                      | 'all'
                      | 'paid'
                      | 'credit'
                      | 'open_active'
                      | 'reservation'
                      | 'cancelled'
                  )
                }
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
              >
                <option value="all">{tr(language, 'ທຸກປະເພດ', 'All Types')}</option>
                <option value="paid">{tr(language, 'ບິນຮັບເງິນແລ້ວ', 'Paid Receipts')}</option>
                <option value="open_active">{tr(language, 'ກຳລັງນັ່ງ / ກຳລັງເປີດ', 'Seated / Active Open')}</option>
                <option value="reservation">{tr(language, 'ບິນສັ່ງຈອງ', 'Reservations')}</option>
                <option value="credit">{tr(language, 'ບິນຕິດໜີ້', 'Credit Bills')}</option>
                <option value="cancelled">{tr(language, 'ບິນຍົກເລີກ', 'Cancelled / Void')}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#5C665E] mb-1">
                {tr(language, 'ຄົ້ນຫາ', 'Search')}
              </label>
              <input
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
                placeholder={tr(language, 'ເລກບິນ / ໂຕະ / ຊື່...', 'Order / table / name...')}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
              />
            </div>
          </div>

          {/* 5-Category Count & Money Summary Grid (always shows 0 if none yet) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {(
              [
                {
                  key: 'paid',
                  label: tr(language, 'ບິນຮັບເງິນແລ້ວ', 'Paid'),
                  cls: 'border-emerald-300 bg-emerald-50/70 text-[#14532D]',
                  activeCls: 'border-[#14532D] bg-[#14532D] text-white',
                },
                {
                  key: 'open_active',
                  label: tr(language, 'ກຳລັງນັ່ງ / ເປີດ', 'Open / Seated'),
                  cls: 'border-amber-300 bg-amber-50/70 text-[#92400E]',
                  activeCls: 'border-[#B45309] bg-[#B45309] text-white',
                },
                {
                  key: 'reservation',
                  label: tr(language, 'ບິນສັ່ງຈອງ', 'Reservations'),
                  cls: 'border-violet-300 bg-violet-50/70 text-violet-900',
                  activeCls: 'border-violet-700 bg-violet-700 text-white',
                },
                {
                  key: 'credit',
                  label: tr(language, 'ບິນຕິດໜີ້', 'Credit Due'),
                  cls: 'border-rose-300 bg-rose-50/70 text-rose-800',
                  activeCls: 'border-rose-700 bg-rose-700 text-white',
                },
                {
                  key: 'cancelled',
                  label: tr(language, 'ບິນຍົກເລີກ', 'Cancelled'),
                  cls: 'border-stone-300 bg-stone-50 text-stone-700',
                  activeCls: 'border-stone-700 bg-stone-700 text-white',
                },
              ] as const
            ).map((card) => {
              const stat = dailyBillsOverview.summary[card.key];
              const isActive = histStatus === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setHistStatus(isActive ? 'all' : card.key)}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    isActive ? card.activeCls : card.cls
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                    <span className="truncate">{card.label}</span>
                    <span className="font-mono-num text-xs font-extrabold">{stat.count}</span>
                  </div>
                  <div className="font-mono-num text-sm font-extrabold mt-1">
                    {formatDisp(stat.amount)}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-[#1A241E]">
                {tr(language, 'ລວມທຸກປະເພດທີ່ພົບ:', 'All matching bills:')}{' '}
                <strong className="font-mono-num text-[#14532D]">
                  {dailyBillsOverview.summary.totalCount}
                </strong>{' '}
                {tr(language, 'ລາຍການ', 'items')}
              </span>
              {dailyBillsOverview.summary.paid.extraDiscount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 font-semibold text-[#92400E]">
                  {tr(language, 'ສ່ວນຕ່າງສ່ວນຫຼຸດເພີ່ມ:', 'Extra Discount Variance:')}{' '}
                  <strong className="font-mono-num">
                    -{formatDisp(dailyBillsOverview.summary.paid.extraDiscount)}
                  </strong>
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {histStatus !== 'all' && (
                <button
                  type="button"
                  onClick={() => setHistStatus('all')}
                  className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  {tr(language, 'ສະແດງທຸກປະເພດ', 'All Categories')}
                </button>
              )}
              {(histDate !== todayStr || histMonth || histStatus !== 'all' || histSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setHistDate(todayStr);
                    setHistMonth('');
                    setHistStatus('all');
                    setHistSearch('');
                  }}
                  className="text-xs font-semibold text-[#B45309] hover:underline cursor-pointer"
                >
                  {tr(language, 'ຣີເຊັດເປັນມື້ນີ້', 'Reset to Today')}
                </button>
              )}
            </div>
          </div>

          {/* Unified Daily Overview Entries List */}
          <div className="border border-[#E5DFD3] rounded-xl overflow-hidden max-h-[380px] overflow-y-auto overscroll-contain divide-y divide-[#F0EAE0]">
            {dailyBillsOverview.entries.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#6B756D]">
                {tr(language, 'ຍັງບໍ່ມີລາຍການບິນໃນໝວດນີ້', 'No bills in this category yet')}
              </div>
            ) : (
              dailyBillsOverview.entries.map((entry) => {
                const badgeMeta =
                  entry.kind === 'paid'
                    ? {
                        label: tr(language, 'ຮັບເງິນແລ້ວ', 'Paid'),
                        cls: 'bg-emerald-50 text-[#14532D] border-emerald-200',
                      }
                    : entry.kind === 'open_active'
                    ? {
                        label: tr(language, 'ກຳລັງນັ່ງ / ເປີດ', 'Open / Seated'),
                        cls: 'bg-amber-50 text-[#92400E] border-amber-300',
                      }
                    : entry.kind === 'reservation'
                    ? {
                        label: tr(language, 'ສັ່ງຈອງ', 'Reserved'),
                        cls: 'bg-violet-50 text-violet-800 border-violet-200',
                      }
                    : entry.kind === 'credit'
                    ? {
                        label: tr(language, `ຕິດໜີ້ ${formatDisp(entry.dueAmount || 0)}`, `Due ${formatDisp(entry.dueAmount || 0)}`),
                        cls: 'bg-rose-50 text-rose-700 border-rose-200',
                      }
                    : {
                        label: tr(language, 'ຍົກເລີກ (VOID)', 'Voided'),
                        cls: 'bg-red-50 text-red-700 border-red-200',
                      };

                return (
                  <div
                    key={entry.id}
                    className="p-3 flex flex-wrap items-center justify-between gap-3 bg-white hover:bg-[#FAF7F2]/60 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num font-bold text-[#1A241E]">
                          {entry.orderNumber}
                        </span>
                        <span className="text-[#5C665E]">{entry.label}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${badgeMeta.cls}`}
                        >
                          {badgeMeta.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6B756D] font-mono-num mt-0.5">
                        {entry.sortMs > 0
                          ? `${formatDateYYYYMMDD(entry.sortMs)} ${formatTimeHHMM(entry.sortMs)} · `
                          : ''}
                        {entry.qtySum} {tr(language, 'ລາຍການ', 'items')}
                        {entry.customerInfo ? ` · ${entry.customerInfo}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div
                          className={`font-mono-num font-bold text-sm ${
                            entry.kind === 'cancelled'
                              ? 'text-stone-400 line-through'
                              : entry.kind === 'credit'
                              ? 'text-rose-700'
                              : entry.kind === 'open_active'
                              ? 'text-[#B45309]'
                              : entry.kind === 'reservation'
                              ? 'text-violet-800'
                              : 'text-[#14532D]'
                          }`}
                        >
                          {formatDisp(entry.amount)}
                        </div>
                        {'order' in entry && (entry.order.discountAmount || 0) > 0 && (
                          <div className="text-[10px] font-mono-num font-semibold text-[#B45309]">
                            {tr(language, 'ຫຼຸດເພີ່ມ', 'Extra')} -{formatDisp(entry.order.discountAmount)}
                          </div>
                        )}
                      </div>

                      {'order' in entry && (entry.kind === 'open_active' || entry.kind === 'credit') && (
                        <button
                          type="button"
                          onClick={() => {
                            loadOrderIntoPos(entry.order);
                            setHistoryOpen(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
                        >
                          {tr(language, 'ເປີດບິນ', 'Open')}
                        </button>
                      )}

                      {'onlineOrder' in entry && (
                        <button
                          type="button"
                          onClick={() => {
                            setBillTab('online_booking');
                            setHistoryOpen(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B45309] text-white text-xs font-bold hover:bg-[#92400E] cursor-pointer"
                        >
                          {tr(language, 'ເປີດ', 'Open')}
                        </button>
                      )}

                      {'reservation' in entry && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              loadReservationDirectly(entry.reservation);
                              setHistoryOpen(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-700 text-white text-xs font-bold hover:bg-violet-800 cursor-pointer"
                          >
                            {tr(language, 'ເປີດບິນ', 'Open')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintReservation(entry.reservation)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E] hover:bg-[#EFE9DD] cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5 text-[#14532D]" />
                            {tr(language, 'ພິມ', 'Print')}
                          </button>
                        </>
                      )}

                      {'order' in entry && (entry.kind === 'paid' || entry.kind === 'credit' || entry.kind === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => setReceiptOrder(entry.order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E] hover:bg-[#EFE9DD] cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#14532D]" />
                          {tr(language, 'ພິມ', 'Print')}
                        </button>
                      )}

                      {'order' in entry && (entry.kind === 'paid' || entry.kind === 'credit') && canVoidPos && (
                        <button
                          type="button"
                          onClick={() => {
                            setVoidPaidTarget(entry.order);
                            setVoidPaidReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-red-200 bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100 cursor-pointer"
                          title={tr(language, 'ຍົກເລີກບິນທີ່ຊຳລະແລ້ວ (VOID)', 'Void completed bill')}
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Void
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </DraggableModal>

      <ConfirmModal
        open={voidConfirmOpen}
        onClose={() => setVoidConfirmOpen(false)}
        onConfirm={handleConfirmVoid}
        danger
        title={tr(language, 'ຢືນຢັນຍົກເລີກບິນ', 'Confirm Void Order')}
        message={tr(
          language,
          'ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການຍົກເລີກບິນນີ້? ໂຕະຈະຖືກປ່ອຍໃຫ້ວ່າງຄືນ.',
          'Are you sure you want to void this order? The table will be released.'
        )}
        confirmLabel={tr(language, 'ຍົກເລີກບິນ', 'Void Order')}
        cancelLabel={tr(language, 'ກັບຄືນ', 'Back')}
      />

      <ConfirmModal
        open={Boolean(cancelOnlineTarget)}
        onClose={() => setCancelOnlineTarget(null)}
        onConfirm={handleConfirmCancelOnline}
        danger
        title={tr(language, 'ຢືນຢັນຍົກເລີກອໍເດີ້ອອນລາຍ', 'Cancel Online Order')}
        message={
          cancelOnlineTarget
            ? tr(
                language,
                `ຕ້ອງການຍົກເລີກອໍເດີ້ ${cancelOnlineTarget.orderNumber} (${cancelOnlineTarget.customerName}) ແທ້ບໍ?`,
                `Cancel online order ${cancelOnlineTarget.orderNumber}?`
              )
            : ''
        }
        confirmLabel={tr(language, 'ຍົກເລີກອໍເດີ້', 'Cancel Order')}
        cancelLabel={tr(language, 'ກັບຄືນ', 'Back')}
      />

      <ConfirmModal
        open={Boolean(cancelResTarget)}
        onClose={() => setCancelResTarget(null)}
        onConfirm={handleConfirmCancelRes}
        danger
        title={tr(language, 'ຢືນຢັນຍົກເລີກການຈອງໂຕະ', 'Cancel Reservation')}
        message={
          cancelResTarget
            ? tr(
                language,
                `ຕ້ອງການຍົກເລີກການຈອງ ${cancelResTarget.reservationNumber} (ໂຕະ ${cancelResTarget.tableCode} · ${cancelResTarget.guestName}) ແທ້ບໍ?`,
                `Cancel reservation ${cancelResTarget.reservationNumber} for table ${cancelResTarget.tableCode}?`
              )
            : ''
        }
        confirmLabel={tr(language, 'ຍົກເລີກການຈອງ', 'Cancel Booking')}
        cancelLabel={tr(language, 'ກັບຄືນ', 'Back')}
      />

      <PosTableOpsModal
        open={tableOpsOpen}
        onClose={() => setTableOpsOpen(false)}
        initialTab={tableOpsInitialTab}
        language={language}
        currency={baseCurrency}
        currentOrder={activeOrder || null}
        availableTables={branchTables.filter((t) => t.status === 'available')}
        otherDineInOrders={dineInOpenOrders.filter((o) => o.id !== editingOrderId)}
        getTableLabel={getTableLabel}
        onMoveTable={async (ordId, tgtTableId) => {
          await moveOrderTable(ordId, tgtTableId);
          setSelectedTableId(tgtTableId);
          showToast(tr(language, 'ຍ້າຍໂຕະສຳເລັດແລ້ວ!', 'Table moved successfully!'));
        }}
        onSplitTable={async (ordId, splitItems, tgtTableId) => {
          const newId = await splitOrderToTable(ordId, splitItems, tgtTableId);
          if (newId === ordId) {
            setSelectedTableId(tgtTableId);
          } else {
            resetBill('dine_in');
          }
          showToast(tr(language, 'ແຍກໂຕະສຳເລັດແລ້ວ!', 'Items split to new table!'));
        }}
        onMergeTables={async (srcOrdId, tgtOrdId) => {
          await mergeOrderTables(srcOrdId, tgtOrdId);
          const targetOrd = orders.find((o) => o.id === tgtOrdId);
          if (targetOrd) {
            setEditingOrderId(targetOrd.id);
            setSelectedTableId(targetOrd.tableId || '');
          } else {
            resetBill('dine_in');
          }
          showToast(tr(language, 'ໂຮມໂຕະສຳເລັດແລ້ວ!', 'Tables merged successfully!'));
        }}
        canCheckoutCurrent={canCheckout}
        onPayForOtherTables={(extraIds) => {
          if (activeOrder) {
            openPaymentModal({ initialExtraOrderIds: extraIds });
          } else if (extraIds.length > 0) {
            const first = dineInOpenOrders.find((o) => o.id === extraIds[0]);
            if (first) {
              loadOrderIntoPos(first);
              if (extraIds.length > 1) {
                setExtraOrderIdsToPay(extraIds.slice(1));
              }
              showToast(
                tr(
                  language,
                  'ເປີດບິນໂຕະທີ່ເລືອກໃນໜ້າບິນແລ້ວ — ກົດຮັບຊຳລະເງິນໄດ້ເລີຍ',
                  'Loaded selected table into bill — ready to checkout'
                )
              );
            }
          }
        }}
        onOpenOtherOrder={(ord) => {
          loadOrderIntoPos(ord);
        }}
      />

      {/* Hold Order vs Checkout-to-Credit Choice Modal */}
      <DraggableModal
        open={holdChoiceOpen}
        onClose={() => setHoldChoiceOpen(false)}
        storageKey="pos_hold_choice"
        title={tr(language, 'ເລືອກຮູບແບບການພັກອໍເດີ້', 'Choose Hold / Credit Option')}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-2.5 text-xs">
          <button
            type="button"
            disabled={busy || isOnlineAlreadyPaid}
            onClick={() => {
              setHoldChoiceOpen(false);
              openPaymentModal({ initialCredit: true, allowCreditDraft: true });
            }}
            className="w-full p-3.5 rounded-xl border-2 border-rose-300 bg-rose-50/75 hover:bg-rose-100/80 text-left space-y-1 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-rose-50/75"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-sm text-rose-800 inline-flex items-center gap-1.5">
                <Wallet className="w-4 h-4" />
                {tr(language, 'ບັນທຶກເປັນບິນຕິດໜີ້ (ເຊັກອອກ ຍັງບໍ່ຈ່າຍ)', 'Record as Credit Bill (Pay Later)')}
              </span>
              <span className="px-2 py-0.5 rounded bg-rose-700 text-white text-[10px] font-bold shrink-0">
                {tr(language, 'ແນະນຳ', 'Credit')}
              </span>
            </div>
            <p className="text-[11px] text-rose-900/85 leading-relaxed">
              {tr(
                language,
                'ລູກຄ້າກິນແລ້ວ ຈະກັບມາຈ່າຍພາຍຫຼັງ/ມື້ໜ້າ · ຍ້າຍບິນໄປເກັບໄວ້ແຖບ "ບິນຕິດໜີ້" & "ການເງິນ → ໜີ້ຄ້າງຊຳລະ", ຫັກສະຕ໋ອກຕາມສູດ, ແລະ ປ່ອຍໂຕະໄປ "ກຳລັງອະນາໄມ" ເພື່ອຮັບແຂກໃໝ່ຕໍ່.',
                'Customer checks out unpaid to pay another day. Moves bill to Credit Bills tab & Finance ledger, deducts recipe stock, and moves the table to Cleaning.'
              )}
            </p>
            {isOnlineAlreadyPaid && (
              <p className="text-[11px] font-semibold text-amber-800 bg-amber-100/80 border border-amber-300 rounded-lg px-2 py-1 mt-1">
                {tr(
                  language,
                  'ອໍເດີ້ອອນລາຍນີ້ຢືນຢັນຮັບເງິນແລ້ວ — ໃຊ້ປຸ່ມ "ຮັບຊຳລະເງິນ" ເພື່ອອອກບິນ',
                  'This online order is already paid — use "Collect Payment" to issue the receipt.'
                )}
              </p>
            )}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setHoldChoiceOpen(false);
              void handleHoldOrder();
            }}
            className="w-full p-3.5 rounded-xl border border-amber-300 bg-amber-50/60 hover:bg-amber-100/70 text-left space-y-1 transition cursor-pointer disabled:opacity-45"
          >
            <div className="font-bold text-amber-900 inline-flex items-center gap-1.5">
              <PauseCircle className="w-4 h-4" />
              {tr(language, 'ພັກບິນຊົ່ວຄາວ (ຍັງນັ່ງຢູ່ / ຍັງບໍ່ເຊັກອອກ)', 'Park Draft Temporarily (Keep Table)')}
            </div>
            <p className="text-[11px] text-amber-900/80 leading-relaxed">
              {tr(
                language,
                'ເກັບບິນໄວ້ໃນແຖບບິນຄ້າງຊົ່ວຄາວເພື່ອກັບມາສັ່ງເພີ່ມ ຫຼື ແກ້ໄຂ (ໂຕະຍັງບໍ່ຖືກປ່ອຍວ່າງ).',
                'Keep draft in the open bills bar to add more items later (table stays occupied).'
              )}
            </p>
          </button>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setHoldChoiceOpen(false)}
              className="px-4 py-1.5 rounded-xl border border-[#E5DFD3] font-bold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
            >
              {tr(language, 'ຍົກເລີກ', 'Cancel')}
            </button>
          </div>
        </div>
      </DraggableModal>

      {/* Inline POS Credit Debt Repayment Modal */}
      <PosCreditRepayModal
        order={repayCreditTarget}
        onClose={() => setRepayCreditTarget(null)}
        language={language}
        baseCurrency={baseCurrency}
        rates={rates}
        branchAccounts={branchAccounts}
        formatDisp={formatDisp}
        onSubmitRepayment={recordCreditRepayment}
        onRepaymentSuccess={(updatedPreview, amtPaid, cur) => {
          setReceiptOrder(updatedPreview);
          if (updatedPreview.paymentStatus === 'paid') {
            resetPosToDineInHome();
          }
          showToast(
            updatedPreview.paymentStatus === 'paid'
              ? tr(
                  language,
                  `ປິດຍອດໜີ້ ${updatedPreview.orderNumber} ຄົບແລ້ວ (${formatMoney(amtPaid, cur)})!`,
                  `Settled credit bill ${updatedPreview.orderNumber} (${formatMoney(amtPaid, cur)})!`
                )
              : tr(
                  language,
                  `ຫັກລົບໜີ້ ${updatedPreview.orderNumber} ແລ້ວ ${formatMoney(amtPaid, cur)} · ຍັງຄ້າງ ${formatDisp(updatedPreview.dueAmount)}`,
                  `Deducted ${formatMoney(amtPaid, cur)} from ${updatedPreview.orderNumber} · Due: ${formatDisp(updatedPreview.dueAmount)}`
                )
          );
        }}
      />

      {/* Edit Reservation Details Modal */}
      <ReservationEditModal
        reservation={editingReservation}
        branchTables={branchTables}
        language={language}
        onClose={() => setEditingReservation(null)}
        onSave={async (id, patch) => {
          await updateReservationDetails(id, patch);
          if (selectedReservationId === id) {
            setSelectedTableId(patch.tableId);
            setCustomerName(patch.guestName);
            setCustomerPhone(patch.guestPhone);
            setGuestCount(patch.guests);
            setBillNote(patch.note || '');
          }
        }}
        onSaved={(msg) => showToast(msg)}
      />

      {/* Edit Credit Bill Info / Due Date Modal */}
      <DraggableModal
        open={Boolean(editingCreditOrder)}
        onClose={() => setEditingCreditOrder(null)}
        storageKey="pos_edit_credit"
        title={tr(
          language,
          `ແກ້ໄຂບິນຕິດໜີ້ ${editingCreditOrder?.orderNumber || ''}`,
          `Edit Credit Bill ${editingCreditOrder?.orderNumber || ''}`
        )}
        maxWidthClass="max-w-md"
      >
        {editingCreditOrder && (
          <form onSubmit={handleSaveCreditEdit} className="space-y-3 text-xs">
            <div className="bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between">
              <span className="font-semibold text-rose-800">
                {tr(language, 'ຍອດຄ້າງຊຳລະ', 'Remaining Due')}
              </span>
              <span className="font-mono-num font-extrabold text-sm text-rose-700">
                {formatDisp(editingCreditOrder.dueAmount || 0)}
              </span>
            </div>
            <div>
              <label className="block font-bold text-[#1A241E] mb-1">
                {tr(language, 'ຊື່ລູກຄ້າ / ຜູ້ຕິດໜີ້', 'Customer Name')}
              </label>
              <input
                value={editCrName}
                onChange={(e) => setEditCrName(e.target.value)}
                placeholder={tr(language, 'ຊື່ລູກຄ້າ...', 'Customer name...')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-[#1A241E] mb-1">
                  {tr(language, 'ເບີໂທ', 'Phone')}
                </label>
                <input
                  value={editCrPhone}
                  onChange={(e) => setEditCrPhone(e.target.value)}
                  placeholder="020 ..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-mono-num focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block font-bold text-[#1A241E] mb-1">
                  {tr(language, 'ວັນທີນັດຊຳລະ', 'Due Date')}
                </label>
                <input
                  type="date"
                  value={editCrDueDate}
                  onChange={(e) => setEditCrDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-mono-num focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
            <div>
              <label className="block font-bold text-[#1A241E] mb-1">
                {tr(language, 'ໝາຍເຫດ', 'Note')}
              </label>
              <textarea
                rows={2}
                value={editCrNote}
                onChange={(e) => setEditCrNote(e.target.value)}
                placeholder={tr(language, 'ລາຍລະອຽດເພີ່ມເຕີມ...', 'Additional note...')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            {editCrError && (
              <div className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                {editCrError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F0EAE0]">
              <button
                type="button"
                onClick={() => setEditingCreditOrder(null)}
                className="px-3.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-bold text-[#4B554E] hover:bg-[#EFE9DD] cursor-pointer"
              >
                {tr(language, 'ຍົກເລີກ', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-700 text-white font-bold hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {tr(language, 'ບັນທຶກ', 'Save')}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Void Completed / Paid Bill Modal */}
      <DraggableModal
        open={Boolean(voidPaidTarget)}
        onClose={() => setVoidPaidTarget(null)}
        storageKey="pos_void_paid"
        title={tr(
          language,
          `VOID ບິນ ${voidPaidTarget?.orderNumber || ''}`,
          `Void Paid Bill ${voidPaidTarget?.orderNumber || ''}`
        )}
        maxWidthClass="max-w-md"
      >
        {voidPaidTarget && (
          <form onSubmit={handleVoidCompletedSubmit} className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 space-y-1">
              <div className="font-bold">
                {tr(language, 'ຄຳເຕືອນ: ການ VOID ບິນທີ່ປິດແລ້ວຈະ:', 'Warning: Voiding this completed bill will:')}
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                <li>{tr(language, 'ຄືນຍອດເງິນອອກຈາກບັນຊີຮັບເງິນ ແລະ ກະເງິນສົດ', 'Reverse receiving account & open cash shift')}</li>
                <li>{tr(language, 'ຄືນຄະແນນສະສົມ/ຍອດໃຊ້ຈ່າຍສະມາຊິກ (ຖ້າມີ)', 'Reverse member loyalty points & spend')}</li>
                <li>{tr(language, 'ຄືນສະຕ໋ອກວັດຖຸດິບທີ່ຫັກຕາມສູດ (ຖ້າຫັກໄວ້)', 'Restore auto-deducted recipe stock')}</li>
                <li>{tr(language, 'ບັນທຶກປະຫວັດ Audit Log ຖາວອນ', 'Write a permanent Audit Log entry')}</li>
              </ul>
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ເຫດຜົນການ VOID *', 'Reason for Void *')}
              </label>
              <input
                required
                value={voidPaidReason}
                onChange={(e) => setVoidPaidReason(e.target.value)}
                placeholder={tr(language, 'ເຊັ່ນ: ຄິດເງິນຜິດ, ລູກຄ້າຍົກເລີກ, ຊ້ຳບິນ...', 'e.g. Wrong charge, duplicate bill...')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
              <button
                type="button"
                onClick={() => setVoidPaidTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DFD3] font-bold text-[#5C665E] cursor-pointer"
              >
                {tr(language, 'ຍົກເລີກ', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={busy || !voidPaidReason.trim()}
                className="px-4 py-2 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {tr(language, 'ຢືນຢັນ VOID ບິນ', 'Confirm VOID')}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      <ManagerPinModal
        open={Boolean(pinPrompt)}
        language={language}
        expectedHash={settings?.managerPinConfig?.pinHash}
        actionLabel={pinPrompt?.label}
        onClose={() => setPinPrompt(null)}
        onSuccess={() => {
          const fn = pinPrompt?.action;
          setPinPrompt(null);
          fn?.();
        }}
      />

      <PrintModal
        open={Boolean(receiptOrder || printOnlineOrder || printReservation)}
        onClose={() => {
          setReceiptOrder(null);
          setPrintOnlineOrder(null);
          setPrintReservation(null);
        }}
        order={receiptOrder}
        onlineOrder={printOnlineOrder}
        reservation={printReservation}
      />
    </div>
  );
};
