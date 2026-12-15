import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  Banknote,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  Hourglass,
  Landmark,
  ListChecks,
  Minus,
  Phone,
  Plus,
  QrCode,
  Receipt,
  Share2,
  ShoppingBag,
  SlidersHorizontal,
  Ticket,
  Trash2,
  UserCog,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useCafe } from '../context/CafeContext';
import { OnlineOrder, OrderItem, Product, TableReservation } from '../types/cafe';
import { HERO_CAFE_IMAGE } from '../utils/starterSeed';
import { convertFromBase, DEFAULT_EXCHANGE_RATES, formatMoney } from '../utils/cafeMath';
import { evaluatePromotion, findBestAutoPromotion } from '../utils/promoEngine';
import { BrandLogo } from './BrandLogo';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';
import { InstallAppButton } from './InstallAppButton';
import { tr } from '../constants/i18n';
import { formatDateYYYYMMDD, formatTimeHHMM } from '../utils/csvHelper';
import {
  attachAutoAudioUnlock,
  loadSoundPrefs,
  playOnlineOrderChime,
  playReservationChime,
  recordLocalOnlineOrderPing,
  recordLocalReservationPing,
  unlockAudioContext,
} from '../utils/soundAlerts';
import {
  resolveShareOrigin,
  useLocalLanInfo,
  useVerifiedPublicOrigin,
} from '../utils/shareLinks';

interface Props {
  onOpenStaffPortal: () => void;
}

const PENDING_STORAGE_KEY = 'sabaibistro_pending_public_v1';
const PENDING_TTL_MS = 24 * 60 * 60 * 1000;

interface PendingRef {
  id: string;
  kind: 'order' | 'reservation';
  code: string;
  createdAtMs: number;
  previewOrder?: {
    orderType: 'pickup' | 'delivery';
    customerName: string;
    customerPhone: string;
    items: OrderItem[];
    netTotal: number;
    note?: string;
  };
  previewReservation?: {
    tableCode: string;
    tableName: string;
    date: string;
    time: string;
    guests: number;
    guestName: string;
    guestPhone: string;
    preOrderItems?: OrderItem[];
    preOrderTotal?: number;
    note?: string;
  };
}

const SWEETNESS_LEVELS = [
  { id: 'sweet_0', lo: 'ບໍ່ຫວານ 0%', en: 'No sugar 0%' },
  { id: 'sweet_25', lo: 'ຫວານໜ້ອຍ 25%', en: 'Less sweet 25%' },
  { id: 'sweet_50', lo: 'ຫວານກາງ 50%', en: 'Half sweet 50%' },
  { id: 'sweet_100', lo: 'ຫວານປົກກະຕິ 100%', en: 'Normal 100%' },
  { id: 'sweet_125', lo: 'ຫວານຫຼາຍ 125%', en: 'Extra sweet 125%' },
];

const SPICE_LEVELS = [
  { id: 'spice_0', lo: 'ບໍ່ເພັດ', en: 'Not spicy' },
  { id: 'spice_1', lo: 'ເພັດໜ້ອຍ', en: 'Mild spicy' },
  { id: 'spice_2', lo: 'ເພັດກາງ', en: 'Medium spicy' },
  { id: 'spice_3', lo: 'ເພັດຫຼາຍ', en: 'Extra spicy' },
];

const BAR_EXTRA_CHIPS = [
  { lo: 'ນ້ຳກ້ອນໜ້ອຍ', en: 'Less ice' },
  { lo: 'ບໍ່ໃສ່ນ້ຳກ້ອນ', en: 'No ice' },
  { lo: 'ແຍກນ້ຳກ້ອນ', en: 'Ice on side' },
];

const KITCHEN_EXTRA_CHIPS = [
  { lo: 'ບໍ່ໃສ່ຜັກ', en: 'No veggies' },
  { lo: 'ບໍ່ໃສ່ແປ້ງນົວ', en: 'No MSG' },
  { lo: 'ບໍ່ໃສ່ຫອມບົ່ວ', en: 'No onion' },
];

function loadPendingRefs(): PendingRef[] {
  try {
    const raw = window.localStorage.getItem(PENDING_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - PENDING_TTL_MS;
    return parsed.filter(
      (x): x is PendingRef =>
        Boolean(x) &&
        typeof x.id === 'string' &&
        (x.kind === 'order' || x.kind === 'reservation') &&
        typeof x.createdAtMs === 'number' &&
        x.createdAtMs >= cutoff
    );
  } catch {
    return [];
  }
}

function savePendingRefs(refs: PendingRef[]) {
  try {
    window.localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(refs));
  } catch {
    // ignore storage quota errors
  }
}

export const PublicOrderingView: React.FC<Props> = ({ onOpenStaffPortal }) => {
  const {
    language,
    setLanguage,
    settings,
    branches,
    categories,
    modifierGroups,
    products,
    promotions,
    publicTables,
    publicTableSlots,
    displayCurrency,
    setDisplayCurrency,
    submitPublicOnlineOrder,
    createPublicReservation,
  } = useCafe();

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [heroQrDataUrl, setHeroQrDataUrl] = useState('');
  const [heroQrModalOpen, setHeroQrModalOpen] = useState(false);
  const [heroQrCopied, setHeroQrCopied] = useState(false);
  const lastOrderStatusRef = useRef<Record<string, string>>({});

  useEffect(() => {
    setHeroImgFailed(false);
  }, [settings?.heroImageUrl]);

  useEffect(() => attachAutoAudioUnlock(), []);

  const [selectedBranchId, setSelectedBranchId] = useState(branches[0]?.id || 'branch_main');
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [cart, setCart] = useState<OrderItem[]>([]);

  // Always-open Customize / Modifier modal state (supports adding new OR editing existing cart line)
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [selectedMods, setSelectedMods] = useState<Record<string, string[]>>({});
  const [modQty, setModQty] = useState<number>(1);
  const [modQuickLevel, setModQuickLevel] = useState<string>('');
  const [modCustomNote, setModCustomNote] = useState<string>('');
  const [showAllModGroups, setShowAllModGroups] = useState<boolean>(false);

  // Batch / Multi-order quick selection state
  const [batchMode, setBatchMode] = useState<boolean>(false);
  const [batchSelections, setBatchSelections] = useState<
    Record<string, { qty: number; level: string }>
  >({});

  // Cart & Pending unaccepted bills modal state
  const [cartModalOpen, setCartModalOpen] = useState<boolean>(false);
  const [pendingModalOpen, setPendingModalOpen] = useState<boolean>(false);

  // Checkout modal state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [orderType, setOrderType] = useState<'pickup' | 'delivery'>('pickup');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qr' | 'bank_transfer'>('cash');
  const [paymentRef, setPaymentRef] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [orderSuccessNo, setOrderSuccessNo] = useState<string | null>(null);

  // Table booking modal state
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingTableId, setBookingTableId] = useState('');
  const [bookingDate, setBookingDate] = useState(() => formatDateYYYYMMDD(Date.now()));
  const [bookingTime, setBookingTime] = useState('18:00');
  const [bookingGuests, setBookingGuests] = useState(2);
  const [bookingName, setBookingName] = useState('');
  const [bookingPhone, setBookingPhone] = useState('');
  const [bookingNote, setBookingNote] = useState('');
  const [includeCartInBooking, setIncludeCartInBooking] = useState(true);
  const [bookingSuccessNo, setBookingSuccessNo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Live pending order/reservation tracker
  const [pendingRefs, setPendingRefs] = useState<PendingRef[]>(() => loadPendingRefs());
  const [liveOrders, setLiveOrders] = useState<Record<string, OnlineOrder>>({});
  const [liveReservations, setLiveReservations] = useState<Record<string, TableReservation>>({});
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'warn' } | null>(null);
  const langRef = useRef(language);
  langRef.current = language;

  const showToast = (msg: string, tone: 'success' | 'warn' = 'success') => {
    setToast({ msg, tone });
    window.setTimeout(() => setToast(null), 4200);
  };

  useEffect(() => {
    savePendingRefs(pendingRefs);
  }, [pendingRefs]);

  // Subscribe to each unaccepted order / reservation document via Firestore onSnapshot
  useEffect(() => {
    if (pendingRefs.length === 0) return;

    const unsubs = pendingRefs.map((refItem) => {
      const colName = refItem.kind === 'order' ? 'onlineOrders' : 'tableReservations';
      return onSnapshot(
        doc(db, colName, refItem.id),
        (snap) => {
          if (!snap.exists()) {
            // Only prune if older than 8 seconds (avoid race right after submit)
            if (Date.now() - refItem.createdAtMs > 8000) {
              setPendingRefs((prev) => prev.filter((x) => !(x.id === refItem.id && x.kind === refItem.kind)));
            }
            return;
          }
          const data = { id: snap.id, ...(snap.data() as Record<string, unknown>) };
          if (refItem.kind === 'order') {
            const ord = data as unknown as OnlineOrder;
            const prevKey = lastOrderStatusRef.current[refItem.id];
            const nextKey = `${ord.status}|${ord.handedOver ? '1' : '0'}`;
            lastOrderStatusRef.current[refItem.id] = nextKey;
            const l = langRef.current;

            if (ord.status !== 'received') {
              setPendingRefs((prev) => prev.filter((x) => !(x.id === refItem.id && x.kind === 'order')));
              setLiveOrders((prev) => {
                const copy = { ...prev };
                delete copy[refItem.id];
                return copy;
              });
              if (ord.status === 'cancelled') {
                showToast(
                  tr(l, `ອໍເດີ້ ${ord.orderNumber || refItem.code} ຖືກຍົກເລີກແລ້ວ`, `Order ${ord.orderNumber || refItem.code} was cancelled`),
                  'warn'
                );
              } else if (ord.status === 'completed') {
                showToast(
                  tr(l, `ອໍເດີ້ ${ord.orderNumber || refItem.code} ສຳເລັດແລ້ວ! ຂອບໃຈທີ່ໃຊ້ບໍລິການ`, `Order ${ord.orderNumber || refItem.code} completed! Thank you`),
                  'success'
                );
              } else {
                showToast(
                  tr(l, `ຮ້ານຍອມຮັບອໍເດີ້ ${ord.orderNumber || refItem.code} ແລ້ວ! ກຳລັງສົ່ງຄົວ`, `Order ${ord.orderNumber || refItem.code} accepted and sent to kitchen!`),
                  'success'
                );
              }
            } else {
              setLiveOrders((prev) => ({ ...prev, [refItem.id]: ord }));
              void prevKey;
            }
          } else {
            const res = data as unknown as TableReservation;
            if (res.status !== 'pending') {
              setPendingRefs((prev) => prev.filter((x) => !(x.id === refItem.id && x.kind === 'reservation')));
              setLiveReservations((prev) => {
                const copy = { ...prev };
                delete copy[refItem.id];
                return copy;
              });
              const l = langRef.current;
              if (res.status === 'cancelled') {
                showToast(
                  tr(l, `ການຈອງ ${res.reservationNumber || refItem.code} ຖືກຍົກເລີກແລ້ວ`, `Reservation ${res.reservationNumber || refItem.code} was cancelled`),
                  'warn'
                );
              } else {
                showToast(
                  tr(l, `ຮ້ານຢືນຢັນການຈອງໂຕະ ${res.tableCode} (${res.reservationNumber || refItem.code}) ແລ້ວ!`, `Reservation ${res.reservationNumber || refItem.code} confirmed!`),
                  'success'
                );
              }
            } else {
              setLiveReservations((prev) => ({ ...prev, [refItem.id]: res }));
            }
          }
        },
        () => {
          // ignore transient permission/network hiccup
        }
      );
    });

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [pendingRefs.map((r) => `${r.kind}:${r.id}`).join('|')]);

  const rates = settings?.exchangeRates || DEFAULT_EXCHANGE_RATES;
  const baseCurrency = settings?.baseCurrency || 'LAK';

  const formatDisplay = (baseAmt: number) =>
    formatMoney(convertFromBase(baseAmt, displayCurrency, rates, baseCurrency), displayCurrency);

  const sortedActiveCategories = useMemo(
    () =>
      categories
        .filter((c) => c.isActive)
        .slice()
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [categories]
  );

  const groupedProducts = useMemo(() => {
    const onlineAll = products.filter((p) => p.isActive && p.showOnline);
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
      const catItems = sortItems(onlineAll.filter((p) => p.categoryId === cat.id));
      if (catItems.length > 0) {
        catItems.forEach((p) => assigned.add(p.id));
        groups.push({
          id: cat.id,
          name: cat.name,
          nameLo: cat.nameLo,
          items: catItems.map((p, idx) => ({ product: p, seq: idx + 1 })),
        });
      }
    }

    if (selectedCat === 'all') {
      const rest = sortItems(onlineAll.filter((p) => !assigned.has(p.id)));
      if (rest.length > 0) {
        groups.push({
          id: '_other',
          name: 'Other',
          nameLo: 'ອື່ນໆ',
          items: rest.map((p, idx) => ({ product: p, seq: idx + 1 })),
        });
      }
    }

    return groups;
  }, [products, sortedActiveCategories, selectedCat]);

  const activeBranch = useMemo(() => {
    return branches.find((b) => b.id === selectedBranchId) || branches[0] || null;
  }, [branches, selectedBranchId]);

  const effectiveBranchId = activeBranch?.id || selectedBranchId;

  const { lanUrls } = useLocalLanInfo(true);
  const { verifiedPublicOrigin } = useVerifiedPublicOrigin(settings, true);

  const storefrontQrUrl = useMemo(() => {
    try {
      const base = resolveShareOrigin({
        mode: 'auto',
        settings,
        lanUrls,
        verifiedPublicOrigin,
      });
      const branchQ = effectiveBranchId ? `&branch=${encodeURIComponent(effectiveBranchId)}` : '';
      return `${base.replace(/\/+$/, '')}/?order=1${branchQ}`;
    } catch {
      return '';
    }
  }, [effectiveBranchId, settings, lanUrls, verifiedPublicOrigin]);

  useEffect(() => {
    if (!storefrontQrUrl) {
      setHeroQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(storefrontQrUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#14532D', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setHeroQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setHeroQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [storefrontQrUrl]);

  const branchTables = useMemo(() => {
    return publicTables
      .filter((t) => t.branchId === effectiveBranchId)
      .slice()
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [publicTables, effectiveBranchId]);

  const todayStr = formatDateYYYYMMDD(Date.now());

  const bookedTableIdsForDate = useMemo(() => {
    const set = new Set<string>();
    for (const slot of publicTableSlots) {
      if (
        slot.branchId === effectiveBranchId &&
        slot.date === bookingDate &&
        slot.status !== 'cancelled' &&
        slot.status !== 'completed'
      ) {
        set.add(slot.tableId);
      }
    }
    return set;
  }, [publicTableSlots, effectiveBranchId, bookingDate]);

  const availableBookingTables = useMemo(() => {
    return branchTables.filter((t) => {
      if (bookedTableIdsForDate.has(t.id)) return false;
      if (
        bookingDate === todayStr &&
        (t.status === 'occupied' || t.status === 'billing' || t.status === 'reserved')
      ) {
        return false;
      }
      return true;
    });
  }, [branchTables, bookedTableIdsForDate, bookingDate, todayStr]);

  useEffect(() => {
    if (availableBookingTables.length === 0) {
      if (bookingTableId !== '') setBookingTableId('');
    } else if (!availableBookingTables.some((t) => t.id === bookingTableId)) {
      setBookingTableId(availableBookingTables[0].id);
    }
  }, [availableBookingTables, bookingTableId]);

  const sortedPendingRefs = useMemo(
    () => pendingRefs.slice().sort((a, b) => b.createdAtMs - a.createdAtMs),
    [pendingRefs]
  );

  const openProductAdd = (product: Product) => {
    const linkedIds = (product.modifierGroupIds || []).filter((gid) =>
      modifierGroups.some((g) => g.id === gid)
    );
    const defaults: Record<string, string[]> = {};
    for (const gid of linkedIds) {
      const grp = modifierGroups.find((g) => g.id === gid);
      if (grp && grp.options.length > 0 && grp.required) {
        defaults[gid] = [grp.options[0].id];
      }
    }
    setEditingLineId(null);
    setSelectedMods(defaults);
    setModQty(1);
    setModQuickLevel('');
    setModCustomNote('');
    setShowAllModGroups(false);
    setCustomizingProduct(product);
  };

  const openEditCartItem = (item: OrderItem) => {
    const found = products.find((p) => p.id === item.productId);
    const prevDelta = (item.modifiers || []).reduce((s, m) => s + (m.priceDelta || 0), 0);
    const targetProduct: Product = found || {
      id: item.productId,
      sku: '',
      name: item.name,
      nameLo: item.nameLo,
      categoryId: '',
      station: item.station,
      price: Math.max(0, item.unitPrice - prevDelta),
      cost: item.unitCost || 0,
      modifierGroupIds: [],
      showOnline: true,
      isActive: true,
    };

    const linkedIds = (targetProduct.modifierGroupIds || []).filter((gid) =>
      modifierGroups.some((g) => g.id === gid)
    );
    const restored: Record<string, string[]> = {};
    let restoredQuick = '';
    const matchedOptNames = new Set<string>();
    const unmatchedLabels: string[] = [];
    let needsAll = false;
    const quickList = targetProduct.station === 'bar' ? SWEETNESS_LEVELS : SPICE_LEVELS;

    for (const m of item.modifiers || []) {
      const qHit = quickList.find((lv) => lv.lo === m.optionName || lv.en === m.optionName);
      if (qHit) {
        restoredQuick = qHit.id;
        matchedOptNames.add(m.optionName);
        continue;
      }
      let grp = modifierGroups.find(
        (g) =>
          (g.nameLo === m.groupName || g.name === m.groupName) &&
          g.options.some((o) => o.nameLo === m.optionName || o.name === m.optionName)
      );
      if (!grp) {
        grp = modifierGroups.find((g) =>
          g.options.some((o) => o.nameLo === m.optionName || o.name === m.optionName)
        );
      }
      if (grp) {
        const opt = grp.options.find(
          (o) => o.nameLo === m.optionName || o.name === m.optionName
        );
        if (opt) {
          restored[grp.id] = [...(restored[grp.id] || []), opt.id];
          matchedOptNames.add(m.optionName);
          if (!linkedIds.includes(grp.id)) needsAll = true;
          continue;
        }
      }
      if (m.optionName) unmatchedLabels.push(m.optionName);
    }

    let freeText = '';
    const rawNote = (item.note || '').trim();
    if (rawNote) {
      const modPrefix = (item.modifiers || []).map((m) => m.optionName).join(' · ');
      if (rawNote.includes('|')) {
        freeText = rawNote
          .split('|')
          .map((s) => s.trim())
          .filter((s) => s && s !== modPrefix)
          .join(' | ');
      } else if (rawNote !== modPrefix && !matchedOptNames.has(rawNote)) {
        freeText = rawNote;
      }
    }
    const merged = [
      ...unmatchedLabels.filter((lbl) => !freeText.includes(lbl)),
      ...(freeText ? [freeText] : []),
    ];

    setEditingLineId(item.lineId);
    setSelectedMods(restored);
    setModQty(Math.max(1, item.qty));
    setModQuickLevel(restoredQuick);
    setModCustomNote(merged.join(', '));
    setShowAllModGroups(needsAll);
    setCustomizingProduct(targetProduct);
  };

  const adjustBatchQty = (productId: string, delta: number) => {
    setBatchSelections((prev) => {
      const cur = prev[productId] || { qty: 0, level: '' };
      const nextQty = Math.max(0, Math.min(50, cur.qty + delta));
      if (nextQty === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: { ...cur, qty: nextQty } };
    });
  };

  const setBatchLevel = (productId: string, level: string) => {
    setBatchSelections((prev) => {
      const cur = prev[productId] || { qty: 1, level: '' };
      return { ...prev, [productId]: { ...cur, level } };
    });
  };

  const batchSummary = useMemo(() => {
    let count = 0;
    let total = 0;
    let dishes = 0;
    for (const [pid, sel] of Object.entries(batchSelections)) {
      if (sel.qty <= 0) continue;
      const p = products.find((x) => x.id === pid);
      if (!p) continue;
      dishes++;
      count += sel.qty;
      total += p.price * sel.qty;
    }
    return { dishes, count, total };
  }, [batchSelections, products]);

  const commitBatchToCart = () => {
    let addedCount = 0;
    for (const [pid, sel] of Object.entries(batchSelections)) {
      if (sel.qty <= 0) continue;
      const p = products.find((x) => x.id === pid);
      if (!p) continue;
      const chosen: { groupName: string; optionName: string; priceDelta: number }[] = [];
      if (sel.level) {
        const list = p.station === 'bar' ? SWEETNESS_LEVELS : SPICE_LEVELS;
        const found = list.find((x) => x.id === sel.level);
        if (found) {
          chosen.push({
            groupName:
              p.station === 'bar'
                ? tr(language, 'ລະດັບຄວາມຫວານ', 'Sweetness')
                : tr(language, 'ລະດັບຄວາມເພັດ', 'Spiciness'),
            optionName: language === 'lo' ? found.lo : found.en,
            priceDelta: 0,
          });
        }
      }
      addDirectToCart(p, chosen, sel.qty, '');
      addedCount += sel.qty;
    }
    if (addedCount > 0) {
      setBatchSelections({});
      setBatchMode(false);
      showToast(
        tr(
          language,
          `ເພີ່ມ ${addedCount} ລາຍການເຂົ້າກະຕ່າສຳເລັດ! (ກົດຊື່ເມນູໃນກະຕ່າເພື່ອປັບລົດຊາດໄດ້)`,
          `Added ${addedCount} item(s) to cart! (Tap any item name in cart to customize)`
        ),
        'success'
      );
    }
  };

  const addDirectToCart = (
    product: Product,
    mods: { groupName: string; optionName: string; priceDelta: number }[],
    qtyToAdd = 1,
    extraNote = ''
  ) => {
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
        },
      ];
    });
  };

  const confirmModifiers = () => {
    if (!customizingProduct) return;
    const linkedIds = (customizingProduct.modifierGroupIds || []).filter((gid) =>
      modifierGroups.some((g) => g.id === gid)
    );
    const activeGroupIds = showAllModGroups ? modifierGroups.map((g) => g.id) : linkedIds;
    const chosen: { groupName: string; optionName: string; priceDelta: number }[] = [];

    for (const gid of activeGroupIds) {
      const grp = modifierGroups.find((g) => g.id === gid);
      if (!grp) continue;
      const optIds = selectedMods[gid] || [];
      for (const oid of optIds) {
        const opt = grp.options.find((o) => o.id === oid);
        if (opt) {
          chosen.push({
            groupName: language === 'lo' ? grp.nameLo : grp.name,
            optionName: language === 'lo' ? opt.nameLo : opt.name,
            priceDelta: opt.priceDelta,
          });
        }
      }
    }

    if (modQuickLevel) {
      const list = customizingProduct.station === 'bar' ? SWEETNESS_LEVELS : SPICE_LEVELS;
      const found = list.find((x) => x.id === modQuickLevel);
      if (found) {
        chosen.push({
          groupName:
            customizingProduct.station === 'bar'
              ? tr(language, 'ລະດັບຄວາມຫວານ', 'Sweetness')
              : tr(language, 'ລະດັບຄວາມເພັດ', 'Spiciness'),
          optionName: language === 'lo' ? found.lo : found.en,
          priceDelta: 0,
        });
      }
    }

    if (editingLineId) {
      const safeQty = Math.max(1, Math.round(modQty));
      const extra = chosen.reduce((s, m) => s + m.priceDelta, 0);
      const unitPrice = customizingProduct.price + extra;
      const parts = [chosen.map((m) => m.optionName).join(' · '), modCustomNote.trim()].filter(
        Boolean
      );
      const combinedNote = parts.join(' | ');
      setCart((prev) =>
        prev.map((x) => {
          if (x.lineId !== editingLineId) return x;
          const updated: OrderItem = {
            ...x,
            qty: safeQty,
            unitPrice,
            modifiers: chosen,
            lineTotal: unitPrice * safeQty,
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
      setCustomizingProduct(null);
      return;
    }

    addDirectToCart(customizingProduct, chosen, modQty, modCustomNote);
    setCustomizingProduct(null);
  };

  const cartTotal = cart.reduce((s, i) => s + i.lineTotal, 0);
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  const onlinePromoEval = useMemo(() => {
    if (cart.length === 0 || cartTotal <= 0) return null;
    if (appliedCouponCode) {
      const matched = promotions.find(
        (p) => (p.code || '').trim().toUpperCase() === appliedCouponCode.toUpperCase()
      );
      if (matched) {
        const res = evaluatePromotion(matched, cart, products, cartTotal, effectiveBranchId, 'online');
        if (res.eligible) return res;
      }
    }
    return findBestAutoPromotion(promotions, cart, products, cartTotal, effectiveBranchId, 'online');
  }, [cart, cartTotal, appliedCouponCode, promotions, products, effectiveBranchId]);

  const promoDiscount = onlinePromoEval?.eligible ? onlinePromoEval.discountAmount : 0;
  const finalCartTotal = Math.max(0, cartTotal - promoDiscount);

  const handleApplyCoupon = () => {
    const clean = couponInput.trim().toUpperCase().replace(/\s+/g, '');
    if (!clean) {
      setAppliedCouponCode('');
      setCouponFeedback(null);
      return;
    }
    const matched = promotions.find((p) => (p.code || '').trim().toUpperCase() === clean);
    if (!matched) {
      setAppliedCouponCode('');
      setCouponFeedback(tr(language, 'ບໍ່ພົບລະຫັດຄູປອງນີ້', 'Coupon code not found'));
      return;
    }
    const res = evaluatePromotion(matched, cart, products, cartTotal, effectiveBranchId, 'online');
    if (!res.eligible) {
      setAppliedCouponCode('');
      setCouponFeedback(
        language === 'lo'
          ? res.reasonLo || 'ຄູປອງຍັງບໍ່ເຂົ້າເງື່ອນໄຂ'
          : res.reasonEn || 'Coupon requirements not met'
      );
      return;
    }
    setAppliedCouponCode(clean);
    setCouponFeedback(null);
  };

  const openBookingModal = (withCart = true) => {
    setBookingSuccessNo(null);
    setIncludeCartInBooking(withCart && cart.length > 0);
    if (!bookingName && customerName) setBookingName(customerName);
    if (!bookingPhone && customerPhone) setBookingPhone(customerPhone);
    setBookingOpen(true);
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0 || !customerName.trim() || customerPhone.trim().length < 4) return;
    void unlockAudioContext(true);
    setSubmitting(true);
    try {
      const submittedItems = cart.map((i) => ({ ...i }));
      const submittedTotal = finalCartTotal;
      const result = await submitPublicOnlineOrder({
        branchId: effectiveBranchId,
        orderType,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() : undefined,
        note: note.trim() || undefined,
        items: submittedItems,
        promoCode: promoDiscount > 0 ? onlinePromoEval?.promo.code : undefined,
        promoName:
          promoDiscount > 0
            ? language === 'lo'
              ? onlinePromoEval?.promo.nameLo
              : onlinePromoEval?.promo.name
            : undefined,
        promoDiscountAmount: promoDiscount > 0 ? promoDiscount : undefined,
        paymentMethod,
        paymentReference: paymentRef.trim() || undefined,
      });

      const soundPrefs = loadSoundPrefs();
      if (soundPrefs.masterEnabled && soundPrefs.newOrderEnabled) {
        void playOnlineOrderChime(soundPrefs.volume).then((played) => {
          if (played) {
            recordLocalOnlineOrderPing({
              id: result.id,
              playedAtMs: Date.now(),
              playedSound: true,
            });
          }
        });
      }
      setCouponInput('');
      setAppliedCouponCode('');
      setCouponFeedback(null);
      setPendingRefs((prev) => [
        {
          id: result.id,
          kind: 'order',
          code: result.orderNumber,
          createdAtMs: Date.now(),
          previewOrder: {
            orderType,
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            items: submittedItems,
            netTotal: submittedTotal,
            note: note.trim() || undefined,
          },
        },
        ...prev.filter((x) => !(x.id === result.id && x.kind === 'order')),
      ]);
      setOrderSuccessNo(result.orderNumber);
      setCart([]);
      setNote('');
      setPaymentRef('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReserveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    const tbl = availableBookingTables.find((t) => t.id === bookingTableId);
    if (!tbl || !bookingName.trim() || bookingPhone.trim().length < 4) return;
    // Unlock Web Audio synchronously inside the submit gesture so autoplay never blocks the chime
    void unlockAudioContext(true);
    setSubmitting(true);
    try {
      const attachedItems =
        includeCartInBooking && cart.length > 0 ? cart.map((i) => ({ ...i })) : undefined;
      const attachedTotal = attachedItems
        ? attachedItems.reduce((s, i) => s + i.lineTotal, 0)
        : undefined;
      const tName = language === 'lo' ? tbl.nameLo || tbl.name : tbl.name;
      const tZone = language === 'lo' ? tbl.zoneLo || tbl.zone : tbl.zone;

      const result = await createPublicReservation({
        branchId: tbl.branchId,
        tableId: tbl.id,
        tableCode: tbl.code,
        tableName: tName,
        zone: tZone,
        guestName: bookingName.trim(),
        guestPhone: bookingPhone.trim(),
        date: bookingDate,
        time: bookingTime,
        guests: bookingGuests,
        note: bookingNote.trim() || undefined,
        preOrderItems: attachedItems,
      });

      const soundPrefs = loadSoundPrefs();
      const shouldRing = soundPrefs.masterEnabled && soundPrefs.reservationEnabled;
      if (shouldRing) {
        void playReservationChime(soundPrefs.volume).then((played) => {
          if (played) {
            recordLocalReservationPing({
              id: result.id,
              playedAtMs: Date.now(),
              playedSound: true,
            });
          }
        });
      }

      setPendingRefs((prev) => [
        {
          id: result.id,
          kind: 'reservation',
          code: result.reservationNumber,
          createdAtMs: Date.now(),
          previewReservation: {
            tableCode: tbl.code,
            tableName: tName,
            date: bookingDate,
            time: bookingTime,
            guests: bookingGuests,
            guestName: bookingName.trim(),
            guestPhone: bookingPhone.trim(),
            preOrderItems: attachedItems,
            preOrderTotal: attachedTotal,
            note: bookingNote.trim() || undefined,
          },
        },
        ...prev.filter((x) => !(x.id === result.id && x.kind === 'reservation')),
      ]);

      setBookingSuccessNo(result.reservationNumber);
      if (attachedItems && attachedItems.length > 0) {
        setCart([]);
      }
      setBookingNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1A241E]">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5DFD3]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-14 sm:h-16 py-1.5 sm:py-0 flex items-center justify-between gap-2 sm:gap-4">
          <div className="min-w-0 shrink max-w-[44vw] sm:max-w-[340px]">
            <BrandLogo
              size="sm"
              subtitle={
                language === 'lo'
                  ? settings?.taglineLo || settings?.tagline || 'ກາເຟພິເສດ & ອາຫານລາວສະໄໝໃໝ່'
                  : settings?.tagline || settings?.taglineLo || 'Specialty Coffee & Modern Lao Kitchen'
              }
            />
          </div>

          <HorizontalScrollStrip className="flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2.5 py-0.5">
            <div className="flex items-center gap-1.5 sm:gap-2.5 ml-auto shrink-0">
              {branches.length > 1 && (
                <select
                  value={effectiveBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="text-[11px] sm:text-xs font-semibold border border-[#E5DFD3] rounded-lg px-2 py-1.5 bg-[#FAF7F2] shrink-0"
                  aria-label="Branch"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {language === 'lo' ? b.nameLo : b.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={displayCurrency}
                onChange={(e) => setDisplayCurrency(e.target.value as 'LAK' | 'THB' | 'USD')}
                className="font-mono-num text-[11px] sm:text-xs font-semibold border border-[#E5DFD3] rounded-lg px-2 py-1.5 bg-[#FAF7F2] shrink-0"
              >
                <option value="LAK">LAK</option>
                <option value="THB">THB</option>
                <option value="USD">USD</option>
              </select>

              <div className="inline-flex rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] p-0.5 text-[11px] sm:text-xs font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => setLanguage('lo')}
                  className={`px-2 py-1 rounded-md cursor-pointer whitespace-nowrap ${
                    language === 'lo' ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
                  }`}
                >
                  ລາວ
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`px-2 py-1 rounded-md cursor-pointer whitespace-nowrap ${
                    language === 'en' ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
                  }`}
                >
                  EN
                </button>
              </div>

              <button
                type="button"
                onClick={() => openBookingModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-violet-300 bg-violet-50 text-[11px] sm:text-xs font-bold text-violet-800 hover:bg-violet-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                {tr(language, 'ຈອງໂຕະ', 'Book Table')}
              </button>

              <InstallAppButton language={language} variant="storefront" />

              <button
                type="button"
                onClick={onOpenStaffPortal}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-[#14532D] text-white text-[11px] sm:text-xs font-semibold hover:bg-[#114224] transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserCog className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(language, 'ພະນັກງານ', 'Staff')}</span>
              </button>
            </div>
          </HorizontalScrollStrip>
        </div>
      </header>

      {/* Live Toast Notification (e.g. when staff accepts an order/booking) */}
      {toast && (
        <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3">
          <div
            className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-between gap-2 shadow-sm ${
              toast.tone === 'success'
                ? 'bg-[#14532D] text-white'
                : 'bg-amber-600 text-white'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {toast.msg}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-0.5 rounded hover:bg-white/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6">
        <div className="relative rounded-2xl overflow-hidden border border-[#E5DFD3] bg-[#1A241E] min-h-[15rem] sm:min-h-[17rem] md:min-h-[19.5rem] flex items-center">
          <img
            src={!heroImgFailed && settings?.heroImageUrl ? settings.heroImageUrl : HERO_CAFE_IMAGE}
            alt={settings?.businessName || 'Lody Coffee Shop'}
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#1A241E]/90 via-[#1A241E]/60 to-transparent" />
          <div className="relative z-10 flex flex-col justify-center p-5 sm:p-8 md:p-10 text-white max-w-2xl">
            {heroQrDataUrl && (
              <button
                type="button"
                onClick={() => setHeroQrModalOpen(true)}
                className="self-start inline-flex items-center gap-2.5 p-1.5 pr-3 mb-2.5 rounded-xl bg-white/95 text-[#1A241E] shadow-md border border-white/80 hover:bg-white transition cursor-pointer"
                title={tr(
                  language,
                  'ສະແກນ QR ເພື່ອຈອງໂຕະ ຫຼື ເປີດໜ້າເວັບອອນລາຍ (ກົດເພື່ອຂະຫຍາຍ)',
                  'Scan QR to book or open online menu (tap to enlarge)'
                )}
              >
                <img
                  src={heroQrDataUrl}
                  alt={tr(language, 'QR ຈອງອອນລາຍ & ເປີດເວັບ', 'Online Booking & Menu QR')}
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-white shrink-0 border border-[#E5DFD3]"
                />
                <div className="text-left leading-tight">
                  <div className="text-[11px] font-bold text-[#14532D] flex items-center gap-1 whitespace-nowrap">
                    <QrCode className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr(language, 'ສະແກນ QR ຈອງອອນລາຍ / ເບິ່ງເວັບ', 'Scan QR · Book / Online Web')}</span>
                  </div>
                  <div className="text-[10px] text-[#5C665E] mt-0.5 whitespace-nowrap">
                    {tr(language, 'ກົດເພື່ອຂະຫຍາຍໃຫຍ່ ຫຼື ດາວໂຫຼດ', 'Tap to enlarge or save QR')}
                  </div>
                </div>
              </button>
            )}
            <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-widest text-amber-300 mb-1.5">
              {activeBranch?.openHours || '07:30 – 21:30'} ·{' '}
              {language === 'lo'
                ? activeBranch?.nameLo || activeBranch?.name || 'ວຽງຈັນ'
                : activeBranch?.name || activeBranch?.nameLo || 'Vientiane'}
            </div>
            <h1 className="text-xl sm:text-3xl md:text-4xl font-bold leading-tight mb-2">
              {language === 'lo'
                ? settings?.businessNameLo || 'Lody Coffee Shop'
                : settings?.businessName || 'Lody Coffee Shop'}
            </h1>
            <p className="text-xs sm:text-sm md:text-base text-white/85 mb-4 line-clamp-2">
              {language === 'lo'
                ? settings?.heroSubtitleLo ||
                  'ສັ່ງກາເຟຄົ່ວສົດ ແລະ ອາຫານຈານຮ້ອນລ່ວງໜ້າ ຫຼື ຈອງໂຕະນັ່ງຊິວໄດ້ທັນທີ.'
                : settings?.heroSubtitle ||
                  'Order fresh-roasted espresso and warm Lao bistro plates ahead, or reserve your table instantly.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openBookingModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#1A241E] text-xs font-bold hover:bg-[#FAF7F2] cursor-pointer"
              >
                <CalendarCheck className="w-4 h-4 text-violet-700" />
                {cartCount > 0
                  ? tr(language, `ຈອງໂຕະພ້ອມເມນູ (${cartCount})`, `Book Table + Menu (${cartCount})`)
                  : tr(language, 'ຈອງໂຕະນັ່ງ', 'Reserve a Table')}
              </button>
              {cartCount > 0 && (
                <button
                  type="button"
                  onClick={() => setCartModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#B45309] text-white text-xs font-bold cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  {tr(language, `ກະຕ່າ (${cartCount}) · ${formatDisplay(cartTotal)}`, `Cart (${cartCount}) · ${formatDisplay(cartTotal)}`)}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Online Menu Section Heading + Batch Multi-Order + Right Pending Bills Button */}
      <section className="max-w-7xl mx-auto px-3 sm:px-6 pt-5 pb-1">
        <div className="flex flex-nowrap items-center justify-between gap-2 sm:gap-3 bg-white border border-[#E5DFD3] rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3.5 shadow-sm overflow-x-auto no-scrollbar">
          <div className="min-w-0 shrink">
            <h2 className="text-xs sm:text-base md:text-lg font-bold text-[#1A241E] leading-snug truncate">
              {tr(language, 'ເມນູອາຫານ & ເຄື່ອງດື່ມອອນລາຍ', 'Online Food & Drink Menu')}
            </h2>
            <p className="text-[10px] sm:text-xs text-[#5C665E] mt-0.5 truncate hidden sm:block">
              {tr(
                language,
                'ເລືອກໝວດໝູ່ ຫຼື ກົດ "ສັ່ງຫຼາຍລາຍການ" ເພື່ອເພີ່ມຫຼາຍເມນູເຂົ້າບິນພ້ອມກັນ',
                'Pick a category or tap "Multi-Order" to add several items to your bill at once'
              )}
            </p>
          </div>

          <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setBatchMode((prev) => {
                  if (prev) setBatchSelections({});
                  return !prev;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                batchMode
                  ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                  : 'bg-[#FAF7F2] text-[#14532D] border-[#14532D]/35 hover:bg-emerald-50'
              }`}
            >
              <ListChecks className="w-4 h-4 shrink-0" />
              <span>
                {batchMode
                  ? tr(language, 'ປິດໂໝດສັ່ງຫຼາຍລາຍການ', 'Exit Multi-Order')
                  : tr(language, 'ສັ່ງຫຼາຍລາຍການ', 'Multi-Order')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCartModalOpen(true)}
              className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                cartCount > 0
                  ? 'bg-[#14532D] text-white border-[#14532D] hover:bg-[#114224] shadow-sm'
                  : 'bg-[#FAF7F2] text-[#14532D] border-[#14532D]/35 hover:bg-emerald-50'
              }`}
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>{tr(language, 'ກະຕ່າສັ່ງຊື້', 'Cart')}</span>
              {cartCount > 0 && (
                <span className="font-mono-num text-[11px] font-semibold text-white/90 hidden sm:inline">
                  · {formatDisplay(cartTotal)}
                </span>
              )}
              <span
                className={`absolute -top-2.5 -right-2 min-w-[22px] h-5 px-1.5 rounded-full font-mono-num text-[11px] font-bold inline-flex items-center justify-center ring-2 ring-white shadow-sm ${
                  cartCount > 0
                    ? 'bg-[#B45309] text-white'
                    : 'bg-[#E5DFD3] text-[#4B554E]'
                }`}
              >
                {cartCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPendingModalOpen(true)}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                pendingRefs.length > 0
                  ? 'bg-amber-50 border-amber-400 text-[#92400E] hover:bg-amber-100 shadow-sm'
                  : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#3E4740] hover:bg-[#EFE9DD]'
              }`}
            >
              {pendingRefs.length > 0 ? (
                <Hourglass className="w-3.5 h-3.5 text-[#B45309] animate-pulse shrink-0" />
              ) : (
                <Receipt className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
              )}
              <span className="text-left leading-tight">
                {tr(
                  language,
                  'ລາຍການບິນສັ່ງຈອງທາງອອນລາຍ (ລ່າສຸດຂຶ້ນກ່ອນ)',
                  'Online Orders & Bookings (Newest First)'
                )}
              </span>
              <span
                className={`min-w-[22px] h-5 px-1.5 rounded-full font-mono-num text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
                  pendingRefs.length > 0
                    ? 'bg-[#B45309] text-white'
                    : 'bg-[#E5DFD3] text-[#4B554E]'
                }`}
              >
                {pendingRefs.length}
              </span>
            </button>
          </div>
        </div>

        {/* Active Multi-Order Action Strip */}
        {batchMode && (
          <div className="mt-2.5 bg-emerald-50 border-2 border-[#14532D]/40 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs font-semibold text-[#14532D]">
              {batchSummary.count > 0
                ? tr(
                    language,
                    `ເລືອກແລ້ວ ${batchSummary.dishes} ເມນູ (${batchSummary.count} ຈຳນວນ) · ລວມ ${formatDisplay(batchSummary.total)}`,
                    `Selected ${batchSummary.dishes} dish(es) (${batchSummary.count} qty) · ${formatDisplay(batchSummary.total)}`
                  )
                : tr(
                    language,
                    'ກົດປຸ່ມ + ໃນແຕ່ລະເມນູ ແລະ ເລືອກຄວາມຫວານ/ຄວາມເພັດ ແລ້ວກົດ "ເພີ່ມທັງໝົດເຂົ້າກະຕ່າ"',
                    'Tap + on multiple dishes, pick quick sweetness/spice, then click Add All to Cart'
                  )}
            </div>
            <div className="flex items-center gap-2">
              {batchSummary.count > 0 && (
                <button
                  type="button"
                  onClick={() => setBatchSelections({})}
                  className="px-2.5 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-semibold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
                >
                  {tr(language, 'ລ້າງທີ່ເລືອກ', 'Clear')}
                </button>
              )}
              <button
                type="button"
                disabled={batchSummary.count === 0}
                onClick={commitBatchToCart}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] disabled:opacity-40 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {batchSummary.count > 0
                  ? tr(
                      language,
                      `ເພີ່ມທັງໝົດ (${batchSummary.count}) ເຂົ້າກະຕ່າ`,
                      `Add All (${batchSummary.count}) to Cart`
                    )
                  : tr(language, 'ເພີ່ມທັງໝົດເຂົ້າກະຕ່າ', 'Add All to Cart')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Full-Width Menu Grid (5 items per row on tablet/laptop/desktop) */}
      <section className="max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-4 space-y-4">
        <div className="space-y-4">
          <HorizontalScrollStrip className="flex items-center gap-2 pb-1 w-full">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-semibold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCat === 'all'
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-white text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
              }`}
            >
              {tr(language, 'ທັງໝົດ', 'All Menu')}
            </button>
            {sortedActiveCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCat(cat.id)}
                className={`px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-semibold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCat === cat.id
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                }`}
              >
                {language === 'lo' ? cat.nameLo : cat.name}
              </button>
            ))}
          </HorizontalScrollStrip>

          {groupedProducts.length === 0 ? (
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-10 text-center text-sm text-[#6B756D]">
              <Coffee className="w-8 h-8 mx-auto mb-2 text-[#B8AF9E]" />
              {tr(
                language,
                'ກຳລັງກຽມເມນູຮ້ານ — ໃຫ້ເຈົ້າຂອງຮ້ານເຂົ້າ "ລະບົບພະນັກງານ" ເພື່ອເປີດໃຊ້ງານຊຸດເລີ່ມຕົ້ນ.',
                'Menu is being prepared — sign in via Staff Portal to initialize starter menu items.'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-1 sm:gap-1.5 md:gap-2">
              {groupedProducts
                .flatMap((grp) => grp.items)
                .map(({ product: p }) => {
                  const titleText = language === 'lo' ? p.nameLo : p.name;
                  const bSel = batchSelections[p.id];
                  const bQty = bSel?.qty || 0;
                  const quickLevels = p.station === 'bar' ? SWEETNESS_LEVELS : SPICE_LEVELS;
                      return (
                        <div
                          key={p.id}
                          className={`bg-white rounded-lg sm:rounded-xl overflow-hidden flex flex-col transition group ${
                            batchMode && bQty > 0
                              ? 'border-2 border-[#14532D] ring-1 ring-[#14532D]/15 bg-emerald-50/30'
                              : 'border border-[#E5DFD3] hover:border-[#14532D]/50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              batchMode ? adjustBatchQty(p.id, 1) : openProductAdd(p)
                            }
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
                                <div className="w-full h-full flex items-center justify-center text-[#B8AF9E]">
                                  {p.station === 'bar' ? (
                                    <Coffee className="w-4 h-4 sm:w-5 sm:h-5" />
                                  ) : (
                                    <UtensilsCrossed className="w-4 h-4 sm:w-5 sm:h-5" />
                                  )}
                                </div>
                              )}
                              {batchMode && bQty > 0 ? (
                                <span className="absolute top-1 right-1 min-w-[18px] h-4 sm:h-5 px-1 rounded-full bg-[#B45309] text-white font-mono-num text-[9px] sm:text-[10px] font-bold flex items-center justify-center shadow-sm">
                                  ×{bQty}
                                </span>
                              ) : (
                                <span
                                  className="absolute top-1 right-1 p-0.5 rounded-md bg-white/90 text-[#14532D] border border-[#E5DFD3] shadow-sm hidden sm:flex"
                                  title={tr(language, 'ປັບແຕ່ງລົດຊາດ', 'Customize')}
                                >
                                  <SlidersHorizontal className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>
                            <div className="p-1 sm:p-1.5 md:p-2 flex-1 flex flex-col justify-between w-full">
                              <h3 className="font-bold text-[8.5px] sm:text-[10.5px] md:text-xs text-[#1A241E] line-clamp-2 leading-tight sm:leading-snug">
                                {titleText}
                              </h3>
                              <div className="font-mono-num text-[8.5px] sm:text-[10.5px] md:text-xs font-bold text-[#14532D] mt-0.5 truncate">
                                {formatDisplay(p.price)}
                              </div>
                            </div>
                          </button>
                          <div className="px-1 pb-1 sm:px-2 sm:pb-2 space-y-1">
                            {batchMode ? (
                              <>
                                <div className="flex items-center justify-between gap-0.5 sm:gap-1">
                                  <button
                                    type="button"
                                    disabled={bQty === 0}
                                    onClick={() => adjustBatchQty(p.id, -1)}
                                    className="w-5 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] flex items-center justify-center hover:bg-[#EFE9DD] disabled:opacity-35 cursor-pointer"
                                  >
                                    <Minus className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                  </button>
                                  <span className="font-mono-num text-[10px] sm:text-xs font-bold text-[#14532D]">
                                    {bQty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => adjustBatchQty(p.id, 1)}
                                    className="w-5 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-[#14532D] text-white flex items-center justify-center hover:bg-[#114224] cursor-pointer"
                                  >
                                    <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                  </button>
                                </div>
                                {bQty > 0 && (
                                  <select
                                    value={bSel?.level || ''}
                                    onChange={(e) => setBatchLevel(p.id, e.target.value)}
                                    className="w-full px-1 py-0.5 sm:py-1 rounded-md sm:rounded-lg border border-[#14532D]/35 bg-white text-[8.5px] sm:text-[10px] font-semibold text-[#1A241E]"
                                  >
                                    <option value="">
                                      {p.station === 'bar'
                                        ? tr(language, 'ຄວາມຫວານ (ປົກກະຕິ)', 'Sweetness (Std)')
                                        : tr(language, 'ຄວາມເພັດ (ປົກກະຕິ)', 'Spice (Std)')}
                                    </option>
                                    {quickLevels.map((lv) => (
                                      <option key={lv.id} value={lv.id}>
                                        {language === 'lo' ? lv.lo : lv.en}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openProductAdd(p)}
                                className="w-full inline-flex items-center justify-center gap-0.5 sm:gap-1 py-0.5 sm:py-1.5 rounded-md sm:rounded-lg bg-[#14532D] text-white text-[8.5px] sm:text-xs font-bold hover:bg-[#114224] cursor-pointer"
                              >
                                <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                <span>{tr(language, 'ເພີ່ມ', 'Add')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                  );
                })}
            </div>
          )}
        </div>

      </section>

      {/* Shopping Cart Modal (opened from middle "ກະຕ່າສັ່ງຊື້" button) */}
      <DraggableModal
        open={cartModalOpen}
        onClose={() => setCartModalOpen(false)}
        storageKey="public_cart_modal"
        title={tr(language, 'ກະຕ່າສັ່ງຊື້', 'Your Order')}
        subtitle={tr(
          language,
          `${cartCount} ລາຍການ · ກົດຊື່ເມນູເພື່ອແກ້ໄຂລົດຊາດໄດ້`,
          `${cartCount} item(s) · Tap item name to edit options`
        )}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3.5">
          {cart.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <ShoppingBag className="w-10 h-10 mx-auto text-[#B8AF9E]" />
              <p className="text-xs sm:text-sm text-[#6B756D]">
                {tr(
                  language,
                  'ຍັງບໍ່ມີເມນູໃນກະຕ່າ — ແຕະເມນູເພື່ອເລືອກຄວາມຫວານ / ລົດຊາດ ແລ້ວເພີ່ມໃສ່ກະຕ່າ',
                  'Your cart is empty — tap any dish to customize and add it here'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[50vh] overflow-y-auto overscroll-contain pr-1">
              {cart.map((item) => (
                <div
                  key={item.lineId}
                  className="flex items-start justify-between gap-2 text-xs sm:text-sm pb-2.5 border-b border-[#F5F1E8] last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => openEditCartItem(item)}
                      title={tr(
                        language,
                        'ກົດເພື່ອປັບຄວາມຫວານ / ລົດຊາດ',
                        'Tap to edit sweetness / spice / options'
                      )}
                      className="inline-flex items-center gap-1 text-left font-semibold text-[#1A241E] hover:text-[#14532D] hover:underline truncate max-w-full cursor-pointer group"
                    >
                      <span className="truncate">
                        {language === 'lo' ? item.nameLo : item.name}
                      </span>
                      <SlidersHorizontal className="w-3 h-3 shrink-0 text-[#8C8476] group-hover:text-[#14532D]" />
                    </button>
                    {item.note && (
                      <button
                        type="button"
                        onClick={() => openEditCartItem(item)}
                        className="block text-left text-[11px] text-[#B45309] hover:underline leading-snug mt-0.5 cursor-pointer"
                      >
                        {item.note}
                      </button>
                    )}
                    <div className="font-mono-num text-xs text-[#14532D] font-semibold mt-0.5">
                      {formatDisplay(item.lineTotal)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((x) =>
                              x.lineId === item.lineId
                                ? { ...x, qty: x.qty - 1, lineTotal: (x.qty - 1) * x.unitPrice }
                                : x
                            )
                            .filter((x) => x.qty > 0)
                        )
                      }
                      className="w-7 h-7 rounded-lg border border-[#E5DFD3] flex items-center justify-center hover:bg-[#FAF7F2] cursor-pointer"
                    >
                      {item.qty === 1 ? (
                        <Trash2 className="w-3.5 h-3.5 text-red-600" />
                      ) : (
                        <Minus className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <span className="font-mono-num w-6 text-center text-xs font-bold">
                      {item.qty}
                    </span>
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
                      className="w-7 h-7 rounded-lg border border-[#E5DFD3] flex items-center justify-center hover:bg-[#FAF7F2] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-[#E5DFD3] pt-3 space-y-2">
            <div className="flex justify-between items-center text-sm font-bold">
              <span>{tr(language, 'ຍອດລວມ', 'Total')}</span>
              <span className="font-mono-num text-base sm:text-lg text-[#14532D]">
                {formatDisplay(cartTotal)}
              </span>
            </div>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => {
                setCartModalOpen(false);
                setOrderSuccessNo(null);
                setCheckoutOpen(true);
              }}
              className="w-full py-2.5 sm:py-3 rounded-xl bg-[#14532D] text-white text-xs sm:text-sm font-bold hover:bg-[#114224] disabled:opacity-45 cursor-pointer"
            >
              {tr(language, 'ສັ່ງຊື້ (ຮັບເອງ / ຈັດສົ່ງ)', 'Order Now (Pickup / Delivery)')}
            </button>
            <button
              type="button"
              onClick={() => {
                setCartModalOpen(false);
                openBookingModal(true);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-violet-300 bg-violet-50 text-violet-800 text-xs font-bold hover:bg-violet-100 cursor-pointer"
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              {cart.length > 0
                ? tr(language, 'ຈອງໂຕະພ້ອມເມນູນີ້', 'Book Table with This Menu')
                : tr(language, 'ຈອງໂຕະລ່ວງໜ້າ', 'Book a Table')}
            </button>
          </div>
        </div>
      </DraggableModal>

      {/* Always-Open Customize / Modifier Modal */}
      {(() => {
        const linkedIds = customizingProduct
          ? (customizingProduct.modifierGroupIds || []).filter((gid) =>
              modifierGroups.some((g) => g.id === gid)
            )
          : [];
        const visibleGroups = customizingProduct
          ? showAllModGroups
            ? modifierGroups
            : linkedIds
                .map((gid) => modifierGroups.find((g) => g.id === gid))
                .filter((g): g is NonNullable<typeof g> => Boolean(g))
          : [];
        const hasSweetGroup = visibleGroups.some((g) =>
          /sweet|ຫວານ|sugar|ນ້ຳຕານ/i.test(`${g.name} ${g.nameLo}`)
        );
        const hasSpiceGroup = visibleGroups.some((g) =>
          /spic|ເພັດ|chili/i.test(`${g.name} ${g.nameLo}`)
        );
        const isBar = customizingProduct?.station === 'bar';
        const showQuickSweet = Boolean(customizingProduct && isBar && !hasSweetGroup);
        const showQuickSpice = Boolean(customizingProduct && !isBar && !hasSpiceGroup);

        const extraDelta = visibleGroups.reduce((sum, grp) => {
          const picked = selectedMods[grp.id] || [];
          return (
            sum +
            picked.reduce(
              (s2, oid) => s2 + (grp.options.find((o) => o.id === oid)?.priceDelta || 0),
              0
            )
          );
        }, 0);
        const unitPreview = customizingProduct ? customizingProduct.price + extraDelta : 0;
        const totalPreview = unitPreview * Math.max(1, modQty);

        return (
          <DraggableModal
            open={Boolean(customizingProduct)}
            onClose={() => {
              setCustomizingProduct(null);
              setEditingLineId(null);
            }}
            storageKey="public_modifiers"
            title={
              customizingProduct
                ? language === 'lo'
                  ? customizingProduct.nameLo
                  : customizingProduct.name
                : ''
            }
            subtitle={
              customizingProduct ? (
                <span className="inline-flex items-center gap-1.5 font-mono-num text-sm font-bold text-[#14532D]">
                  <span>{formatDisplay(unitPreview)}</span>
                  {extraDelta > 0 && (
                    <span className="text-[11px] font-semibold text-[#B45309]">
                      (+{formatDisplay(extraDelta)})
                    </span>
                  )}
                </span>
              ) : undefined
            }
          >
            {customizingProduct && (
              <div className="space-y-3.5">
                {/* Linked / Store Modifier Groups */}
                {visibleGroups.length > 0 && (
                  <div className="space-y-3 max-h-64 overflow-y-auto overscroll-contain pr-1">
                    {visibleGroups.map((grp) => {
                      const picked = selectedMods[grp.id] || [];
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
                                    setSelectedMods((prev) => {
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
                                      +{formatDisplay(opt.priceDelta)}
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

                {/* Built-in Quick Sweetness (drinks) or Spiciness (food) picker */}
                {showQuickSweet && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[#1A241E]">
                      {tr(language, 'ລະດັບຄວາມຫວານ', 'Sweetness Level')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SWEETNESS_LEVELS.map((lv) => {
                        const active = modQuickLevel === lv.id;
                        return (
                          <button
                            key={lv.id}
                            type="button"
                            onClick={() => setModQuickLevel(active ? '' : lv.id)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs leading-tight whitespace-nowrap transition cursor-pointer ${
                              active
                                ? 'border-[#14532D] bg-[#14532D] text-white font-bold'
                                : 'border-[#E5DFD3] bg-white text-[#4B554E] hover:bg-[#FAF7F2]'
                            }`}
                          >
                            {language === 'lo' ? lv.lo : lv.en}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {showQuickSpice && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[#1A241E]">
                      {tr(language, 'ລະດັບຄວາມເພັດ', 'Spiciness Level')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SPICE_LEVELS.map((lv) => {
                        const active = modQuickLevel === lv.id;
                        return (
                          <button
                            key={lv.id}
                            type="button"
                            onClick={() => setModQuickLevel(active ? '' : lv.id)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs leading-tight whitespace-nowrap transition cursor-pointer ${
                              active
                                ? 'border-[#B45309] bg-[#B45309] text-white font-bold'
                                : 'border-[#E5DFD3] bg-white text-[#4B554E] hover:bg-[#FAF7F2]'
                            }`}
                          >
                            {language === 'lo' ? lv.lo : lv.en}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {modifierGroups.length > linkedIds.length && (
                  <button
                    type="button"
                    onClick={() => setShowAllModGroups((v) => !v)}
                    className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                  >
                    {showAllModGroups
                      ? tr(language, '− ຊ່ອນຕົວເລືອກເພີ່ມເຕີມ', '− Hide extra options')
                      : tr(language, '+ ເບິ່ງຕົວເລືອກເພີ່ມເຕີມທັງໝົດຂອງຮ້ານ', '+ Show all store options')}
                  </button>
                )}

                {/* Special Note + Quick Chips */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1A241E]">
                    {tr(language, 'ໝາຍເຫດເພີ່ມເຕີມ (ຖ້າມີ)', 'Special Note (optional)')}
                  </label>
                  <input
                    value={modCustomNote}
                    onChange={(e) => setModCustomNote(e.target.value)}
                    placeholder={
                      isBar
                        ? tr(language, 'ເຊັ່ນ: ແຍກນ້ຳກ້ອນ, ນົມໜ້ອຍ...', 'e.g. ice on side, less milk...')
                        : tr(language, 'ເຊັ່ນ: ບໍ່ໃສ່ຜັກ, ບໍ່ໃສ່ແປ້ງນົວ...', 'e.g. no veggies, no MSG...')
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white focus:outline-none focus:border-[#14532D]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {(isBar ? BAR_EXTRA_CHIPS : KITCHEN_EXTRA_CHIPS).map((chip) => {
                      const label = language === 'lo' ? chip.lo : chip.en;
                      const picked = modCustomNote.includes(label);
                      return (
                        <button
                          key={chip.en}
                          type="button"
                          onClick={() =>
                            setModCustomNote((prev) =>
                              prev.includes(label)
                                ? prev
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter((s) => s && s !== label)
                                    .join(', ')
                                : prev
                                ? `${prev}, ${label}`
                                : label
                            )
                          }
                          className={`px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer ${
                            picked
                              ? 'border-[#14532D] bg-emerald-50 text-[#14532D] font-semibold'
                              : 'border-[#E5DFD3] bg-[#FAF7F2] text-[#5C665E] hover:bg-[#EFE9DD]'
                          }`}
                        >
                          {picked ? '✓ ' : '+ '}
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomizingProduct(null);
                      setEditingLineId(null);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-[#E5DFD3] text-xs font-bold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    {tr(language, 'ຍົກເລີກ', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={confirmModifiers}
                    className="flex-1 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#114224] cursor-pointer"
                  >
                    {editingLineId
                      ? tr(
                          language,
                          `ບັນທຶກການປ່ຽນແປງ · ${formatDisplay(totalPreview)}`,
                          `Save Changes · ${formatDisplay(totalPreview)}`
                        )
                      : tr(
                          language,
                          `ຢືນຢັນເພີ່ມ · ${formatDisplay(totalPreview)}`,
                          `Confirm Add · ${formatDisplay(totalPreview)}`
                        )}
                  </button>
                </div>
              </div>
            )}
          </DraggableModal>
        );
      })()}

      {/* Checkout Modal */}
      <DraggableModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        storageKey="public_checkout_modal"
        title={tr(language, 'ຢືນຢັນອໍເດີ້ອອນລາຍ', 'Confirm Online Order')}
      >
        {orderSuccessNo ? (
          <div className="text-center py-4 space-y-3">
            <CheckCircle2 className="w-12 h-12 text-[#14532D] mx-auto" />
            <h4 className="text-lg font-bold">{tr(language, 'ສົ່ງອໍເດີ້ສຳເລັດ!', 'Order Received!')}</h4>
            <p className="font-mono-num text-xl font-bold text-[#B45309]">{orderSuccessNo}</p>
            <p className="text-xs sm:text-sm text-[#5C665E]">
              {tr(
                language,
                'ລາຍການຂອງທ່ານຈະສະແດງຢູ່ດ້ານເທິງຂອງໜ້າເວັບຈົນກວ່າພະນັກງານຈະກົດຍອມຮັບ.',
                'Your order stays displayed at the top of the page until staff confirms it.'
              )}
            </p>
            <button
              type="button"
              onClick={() => setCheckoutOpen(false)}
              className="px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold cursor-pointer"
            >
              {tr(language, 'ສຳເລັດ', 'Done')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleCheckout} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setOrderType('pickup')}
                className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  orderType === 'pickup' ? 'bg-[#14532D] text-white border-[#14532D]' : 'border-[#E5DFD3]'
                }`}
              >
                {tr(language, 'ມາຮັບເອງ (Pickup)', 'Self Pickup')}
              </button>
              <button
                type="button"
                onClick={() => setOrderType('delivery')}
                className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  orderType === 'delivery' ? 'bg-[#14532D] text-white border-[#14532D]' : 'border-[#E5DFD3]'
                }`}
              >
                {tr(language, 'ຈັດສົ່ງ (Delivery)', 'Delivery')}
              </button>
            </div>

            {/* Compact Order Review */}
            <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-2.5 space-y-1 max-h-32 overflow-y-auto overscroll-contain text-xs">
              {cart.map((it) => (
                <div key={it.lineId} className="flex justify-between gap-2">
                  <div className="min-w-0 truncate">
                    <strong className="font-mono-num">{it.qty}×</strong>{' '}
                    {language === 'lo' ? it.nameLo : it.name}
                    {it.note && <span className="text-[#6B756D] ml-1">({it.note})</span>}
                  </div>
                  <span className="font-mono-num font-semibold shrink-0">
                    {formatDisplay(it.lineTotal)}
                  </span>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ລູກຄ້າ *', 'Your Name *')}</label>
              <input
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
                placeholder={tr(language, 'ຕົວຢ່າງ: ຄຳພັນ', 'e.g. Khamphan')}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ເບີໂທຕິດຕໍ່ *', 'Phone Number *')}</label>
              <input
                required
                minLength={4}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
                placeholder="020 55..."
              />
            </div>

            {orderType === 'delivery' && (
              <div>
                <label className="block text-xs font-semibold mb-1">{tr(language, 'ທີ່ຢູ່ຈັດສົ່ງ *', 'Delivery Address *')}</label>
                <input
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1.5">{tr(language, 'ຊ່ອງທາງຊຳລະ', 'Payment Method')}</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      value: 'cash' as const,
                      lo: 'ເງິນສົດປາຍທາງ/ໜ້າຮ້ານ',
                      en: 'Pay Cash',
                      Icon: Banknote,
                    },
                    {
                      value: 'qr' as const,
                      lo: 'BCEL One QR',
                      en: 'BCEL One QR',
                      Icon: QrCode,
                    },
                    {
                      value: 'bank_transfer' as const,
                      lo: 'ໂອນທະນາຄານ',
                      en: 'Bank Transfer',
                      Icon: Landmark,
                    },
                  ] as const
                ).map(({ value, lo, en, Icon }) => {
                  const selected = paymentMethod === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPaymentMethod(value)}
                      className={`flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-xl border text-[11px] font-bold text-center leading-tight transition cursor-pointer ${
                        selected
                          ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                          : 'bg-white text-[#1A241E] border-[#E5DFD3] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${selected ? 'text-white' : 'text-[#14532D]'}`} />
                      <span>{language === 'lo' ? lo : en}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {paymentMethod !== 'cash' && (
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'ເລກອ້າງອີງການໂອນ (ຖ້າມີ)', 'Transfer Reference (Optional)')}
                </label>
                <input
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ໝາຍເຫດເພີ່ມເຕີມ', 'Order Note')}</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>

            {promotions.some((p) => p.isActive && p.applyOnline) && (
              <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#14532D]">
                  <Ticket className="w-3.5 h-3.5" />
                  {tr(language, 'ໂປຣໂມຊັ້ນ / ລະຫັດຄູປອງ', 'Promotion / Coupon Code')}
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase());
                      setCouponFeedback(null);
                    }}
                    placeholder={tr(language, 'ໃສ່ລະຫັດຄູປອງ (ຖ້າມີ)', 'Enter coupon code')}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-mono-num uppercase"
                  />
                  {appliedCouponCode ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCouponCode('');
                        setCouponInput('');
                        setCouponFeedback(null);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-bold text-red-600 cursor-pointer"
                    >
                      {tr(language, 'ຍົກເລີກ', 'Clear')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold cursor-pointer"
                    >
                      {tr(language, 'ໃຊ້ຄູປອງ', 'Apply')}
                    </button>
                  )}
                </div>
                {couponFeedback && (
                  <div className="text-[11px] font-semibold text-red-600">{couponFeedback}</div>
                )}
                {promoDiscount > 0 && onlinePromoEval && (
                  <div className="flex items-center justify-between text-xs font-bold text-[#14532D] bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg">
                    <span className="truncate pr-2">
                      ✓ {language === 'lo' ? onlinePromoEval.promo.nameLo : onlinePromoEval.promo.name}
                      {onlinePromoEval.promo.code ? ` (${onlinePromoEval.promo.code})` : ''}
                    </span>
                    <span className="font-mono-num shrink-0">-{formatDisplay(promoDiscount)}</span>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#114224] disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? tr(language, 'ກຳລັງສົ່ງ...', 'Submitting...')
                : tr(
                    language,
                    `ຢືນຢັນສັ່ງຊື້ · ${formatDisplay(finalCartTotal)}`,
                    `Submit Order · ${formatDisplay(finalCartTotal)}`
                  )}
            </button>
          </form>
        )}
      </DraggableModal>

      {/* Advance Table Booking Modal (with optional attached menu pre-order!) */}
      <DraggableModal
        open={bookingOpen}
        onClose={() => setBookingOpen(false)}
        storageKey="public_table_booking"
        title={tr(language, 'ຈອງໂຕະລ່ວງໜ້າ', 'Advance Table Reservation')}
      >
        {bookingSuccessNo ? (
          <div className="text-center py-4 space-y-3">
            <CheckCircle2 className="w-12 h-12 text-violet-700 mx-auto" />
            <h4 className="text-lg font-bold">{tr(language, 'ສົ່ງຄຳຂໍຈອງໂຕະແລ້ວ!', 'Reservation Requested!')}</h4>
            <p className="font-mono-num text-xl font-bold text-violet-700">{bookingSuccessNo}</p>
            <p className="text-xs sm:text-sm text-[#5C665E]">
              {tr(
                language,
                'ລາຍການຈອງຂອງທ່ານຈະສະແດງຢູ່ໜ້າເວັບຈົນກວ່າພະນັກງານຈະກົດຢືນຢັນ.',
                'Your booking stays visible on this page until confirmed by staff.'
              )}
            </p>
            <button
              type="button"
              onClick={() => setBookingOpen(false)}
              className="px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold cursor-pointer"
            >
              {tr(language, 'ປິດ', 'Close')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleReserveTable} className="space-y-3.5">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'ວັນທີເຂົ້າຮ້ານ *', 'Visit Date *')}
                </label>
                <input
                  type="date"
                  required
                  min={todayStr}
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'ເວລາເຂົ້າຮ້ານ *', 'Visit Time *')}
                </label>
                <input
                  type="time"
                  required
                  value={bookingTime}
                  onChange={(e) => setBookingTime(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{tr(language, 'ຈຳນວນຄົນ *', 'Guests *')}</label>
                <FormattedNumberInput
                  min={1}
                  max={20}
                  allowDecimal={false}
                  required
                  value={bookingGuests}
                  onChange={(v) => setBookingGuests(Math.max(1, Math.round(v || 1)))}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] text-xs text-center"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold">
                  {tr(language, 'ເລືອກໂຕະທີ່ວ່າງ *', 'Select Available Table *')}
                </label>
                <span className="text-[11px] font-mono-num font-semibold text-[#14532D]">
                  {tr(
                    language,
                    `ວ່າງ ${availableBookingTables.length}/${branchTables.length} ໂຕະ`,
                    `${availableBookingTables.length}/${branchTables.length} free`
                  )}
                </span>
              </div>
              {availableBookingTables.length === 0 ? (
                <div className="px-3 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-xs font-semibold text-[#B45309]">
                  {tr(
                    language,
                    `ບໍ່ມີໂຕະວ່າງໃນວັນທີ ${bookingDate} (ຖືກຈອງໝົດແລ້ວ) — ກະລຸນາເລືອກວັນທີອື່ນ`,
                    `All tables are reserved on ${bookingDate} — please choose another date`
                  )}
                </div>
              ) : (
                <select
                  required
                  value={bookingTableId}
                  onChange={(e) => setBookingTableId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-white"
                >
                  {availableBookingTables.map((t) => {
                    const tName = language === 'lo' ? t.nameLo || t.name : t.name;
                    const tZone = language === 'lo' ? t.zoneLo || t.zone : t.zone;
                    return (
                      <option key={t.id} value={t.id}>
                        {t.code} · {tName} ({tZone} · {t.seats} {tr(language, 'ບ່ອນນັ່ງ', 'seats')})
                      </option>
                    );
                  })}
                </select>
              )}
            </div>

            {/* Optional Pre-Order Menu from Cart */}
            {cart.length > 0 && (
              <div className="bg-violet-50 border border-violet-200 rounded-xl p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-violet-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCartInBooking}
                    onChange={(e) => setIncludeCartInBooking(e.target.checked)}
                    className="rounded border-violet-400 text-violet-700"
                  />
                  <span>
                    {tr(
                      language,
                      `ແນບເມນູໃນກະຕ່າໄປພ້ອມການຈອງ (${cartCount} ລາຍການ · ${formatDisplay(cartTotal)})`,
                      `Attach cart items to booking (${cartCount} items · ${formatDisplay(cartTotal)})`
                    )}
                  </span>
                </label>
                {includeCartInBooking && (
                  <div className="space-y-1 max-h-28 overflow-y-auto overscroll-contain pr-1 text-[11px] pt-1 border-t border-violet-200">
                    {cart.map((it) => (
                      <div key={it.lineId} className="flex justify-between gap-2">
                        <div className="min-w-0 truncate">
                          <strong className="font-mono-num text-violet-900">{it.qty}×</strong>{' '}
                          {language === 'lo' ? it.nameLo : it.name}
                          {it.note && <span className="text-violet-700/80 ml-1">({it.note})</span>}
                        </div>
                        <span className="font-mono-num font-semibold shrink-0 text-violet-900">
                          {formatDisplay(it.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ຜູ້ຈອງ *', 'Guest Name *')}</label>
              <input
                required
                value={bookingName}
                onChange={(e) => setBookingName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ເບີໂທ *', 'Phone *')}</label>
              <input
                required
                minLength={4}
                value={bookingPhone}
                onChange={(e) => setBookingPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ໝາຍເຫດ', 'Note')}</label>
              <input
                value={bookingNote}
                onChange={(e) => setBookingNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || availableBookingTables.length === 0 || !bookingTableId}
              className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-bold hover:bg-violet-800 disabled:opacity-45 cursor-pointer"
            >
              <Clock className="w-4 h-4 inline mr-1.5" />
              {submitting
                ? tr(language, 'ກຳລັງສົ່ງ...', 'Submitting...')
                : includeCartInBooking && cart.length > 0
                ? tr(
                    language,
                    `ຢືນຢັນຈອງໂຕະ + ເມນູ (${formatDisplay(cartTotal)})`,
                    `Confirm Booking + Menu (${formatDisplay(cartTotal)})`
                  )
                : tr(language, 'ຢືນຢັນການຈອງໂຕະ', 'Submit Reservation')}
            </button>
          </form>
        )}
      </DraggableModal>

      {/* Pending Online Orders & Bookings Modal (Newest First, Live Auto-Clear on Staff Accept) */}
      <DraggableModal
        open={pendingModalOpen}
        onClose={() => setPendingModalOpen(false)}
        storageKey="public_pending_bills_modal"
        maxWidthClass="max-w-2xl"
        title={tr(
          language,
          `ລາຍການບິນສັ່ງຈອງທາງອອນລາຍ (${sortedPendingRefs.length})`,
          `Pending Online Orders & Bookings (${sortedPendingRefs.length})`
        )}
        subtitle={tr(
          language,
          'ລຽງລ່າສຸດຂຶ້ນກ່ອນ · ຈະຫາຍໄປທັນທີເມື່ອພະນັກງານກົດຮັບ ແລະ ບັນທຶກເປັນປະຫວັດໃນລະບົບ',
          'Sorted newest first · Clears automatically once staff accept into system history'
        )}
      >
        {sortedPendingRefs.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-sm text-[#6B756D]">
            <CheckCircle2 className="w-10 h-10 mx-auto text-[#14532D]/50" />
            <div className="font-bold text-[#1A241E]">
              {tr(language, 'ບໍ່ມີບິນທີ່ລໍຖ້າຮັບໃນຂະນະນີ້', 'No pending bills right now')}
            </div>
            <p className="text-xs max-w-sm mx-auto">
              {tr(
                language,
                'ເມື່ອທ່ານສັ່ງອາຫານ ຫຼື ຈອງໂຕະອອນລາຍ ບິນຈະສະແດງຢູ່ນີ້ຈົນກວ່າຮ້ານຈະກົດຍອມຮັບ.',
                'When you submit an online order or table booking, it appears here until the store confirms it.'
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[65vh] overflow-y-auto overscroll-contain pr-1">
            {sortedPendingRefs.map((refItem) => {
              const submittedTime = `${formatDateYYYYMMDD(refItem.createdAtMs)} · ${formatTimeHHMM(
                refItem.createdAtMs
              )}`;
              if (refItem.kind === 'order') {
                const live = liveOrders[refItem.id];
                const prev = refItem.previewOrder;
                const items = live?.items || prev?.items || [];
                const total = live?.netTotal ?? prev?.netTotal ?? 0;
                const oType = live?.orderType || prev?.orderType || 'pickup';
                const cName = live?.customerName || prev?.customerName || '';
                const cPhone = live?.customerPhone || prev?.customerPhone || '';
                const oNote = live?.note || prev?.note;

                return (
                  <div
                    key={`pend_ord_${refItem.id}`}
                    className="bg-amber-50/40 border-2 border-amber-300 rounded-xl p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-amber-200/80 pb-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <ShoppingBag className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                          <span className="font-mono-num text-sm font-bold text-[#1A241E]">
                            {live?.orderNumber || refItem.code}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-[#92400E] text-[10px] font-bold">
                            {oType === 'pickup'
                              ? tr(language, 'ມາຮັບເອງ', 'Pickup')
                              : tr(language, 'ຈັດສົ່ງ', 'Delivery')}
                          </span>
                        </div>
                        {(cName || cPhone) && (
                          <div className="text-xs text-[#5C665E] mt-1 flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[#1A241E]">{cName}</span>
                            {cPhone && (
                              <span className="inline-flex items-center gap-0.5 font-mono-num text-[#14532D] font-semibold">
                                <Phone className="w-3 h-3" />
                                {cPhone}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-[11px] font-mono-num text-[#8C8476] mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {submittedTime}
                        </div>
                      </div>
                      {(() => {
                        const st = live?.status || 'received';
                        const badge = live?.handedOver
                          ? {
                              lo: 'ຈັດສົ່ງແລ້ວ · ອອກບິນ',
                              en: 'Delivered · Billing',
                              cls: 'bg-emerald-700 text-white',
                            }
                          : st === 'ready'
                          ? {
                              lo: 'ແຕ່ງສຳເລັດ ✓ · ພ້ອມຮັບ/ສົ່ງ',
                              en: 'Ready ✓',
                              cls: 'bg-[#14532D] text-white',
                            }
                          : st === 'delivering'
                          ? {
                              lo: 'ກຳລັງຈັດສົ່ງ',
                              en: 'Delivering',
                              cls: 'bg-sky-700 text-white',
                            }
                          : st === 'preparing'
                          ? {
                              lo: 'ຄົວກຳລັງແຕ່ງ',
                              en: 'Preparing',
                              cls: 'bg-sky-600 text-white',
                            }
                          : st === 'confirmed'
                          ? {
                              lo: 'ຮັບແລ້ວ · ລໍຖ້າຄົວ',
                              en: 'Confirmed · Queued',
                              cls: 'bg-indigo-600 text-white',
                            }
                          : {
                              lo: 'ລໍຖ້າຮ້ານຮັບ',
                              en: 'Pending',
                              cls: 'bg-[#B45309] text-white',
                            };
                        return (
                          <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 ${badge.cls}`}>
                            {language === 'lo' ? badge.lo : badge.en}
                          </span>
                        );
                      })()}
                    </div>

                    {items.length > 0 && (
                      <div className="bg-white border border-amber-200 rounded-lg p-2.5 space-y-1">
                        {items.map((it) => (
                          <div key={it.lineId} className="flex justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <strong className="font-mono-num text-[#14532D]">{it.qty}×</strong>{' '}
                              <span className="font-semibold text-[#1A241E]">
                                {language === 'lo' ? it.nameLo : it.name}
                              </span>
                              {it.note && (
                                <span className="text-[11px] text-[#B45309] ml-1">({it.note})</span>
                              )}
                            </div>
                            <span className="font-mono-num font-semibold shrink-0">
                              {formatDisplay(it.lineTotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {oNote && (
                      <div className="text-[11px] text-[#92400E] bg-amber-100/60 rounded-lg px-2.5 py-1">
                        {tr(language, 'ໝາຍເຫດ:', 'Note:')} {oNote}
                      </div>
                    )}

                    <div className="flex justify-between items-center font-bold pt-1">
                      <span className="text-[#5C665E]">{tr(language, 'ຍອດລວມ', 'Total')}</span>
                      <span className="font-mono-num text-sm text-[#14532D]">
                        {formatDisplay(total)}
                      </span>
                    </div>
                  </div>
                );
              }

              // Pending reservation card
              const live = liveReservations[refItem.id];
              const prev = refItem.previewReservation;
              const preItems = live?.preOrderItems || prev?.preOrderItems || [];
              const preTotal =
                live?.preOrderTotal ??
                prev?.preOrderTotal ??
                preItems.reduce((s, i) => s + i.lineTotal, 0);

              return (
                <div
                  key={`pend_res_${refItem.id}`}
                  className="bg-violet-50/45 border-2 border-violet-300 rounded-xl p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-violet-200 pb-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <CalendarCheck className="w-3.5 h-3.5 text-violet-700 shrink-0" />
                        <span className="font-mono-num text-sm font-bold text-violet-900">
                          {live?.reservationNumber || refItem.code}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[10px] font-bold">
                          {tr(language, 'ຈອງໂຕະ', 'Table')} {live?.tableCode || prev?.tableCode}
                        </span>
                      </div>
                      <div className="text-xs font-mono-num font-semibold text-violet-800 mt-1">
                        {live?.date || prev?.date} · {live?.time || prev?.time} ·{' '}
                        {live?.guests || prev?.guests} {tr(language, 'ຄົນ', 'guests')}
                      </div>
                      <div className="text-xs text-[#5C665E] mt-0.5 flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#1A241E]">
                          {live?.guestName || prev?.guestName}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-mono-num text-[#14532D] font-semibold">
                          <Phone className="w-3 h-3" />
                          {live?.guestPhone || prev?.guestPhone}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-num text-[#8C8476] mt-0.5 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {submittedTime}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[10px] font-bold shrink-0">
                      {tr(language, 'ລໍຖ້າຢືນຢັນ', 'Pending')}
                    </span>
                  </div>

                  {preItems.length > 0 && (
                    <div className="bg-white border border-violet-200 rounded-lg p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase text-violet-800">
                        {tr(
                          language,
                          `ເມນູສັ່ງລ່ວງໜ້າ (${preItems.length})`,
                          `Pre-ordered Menu (${preItems.length})`
                        )}
                      </div>
                      {preItems.map((it) => (
                        <div key={it.lineId} className="flex justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <strong className="font-mono-num text-violet-900">{it.qty}×</strong>{' '}
                            <span className="font-semibold text-[#1A241E]">
                              {language === 'lo' ? it.nameLo : it.name}
                            </span>
                            {it.note && (
                              <span className="text-[11px] text-[#B45309] ml-1">({it.note})</span>
                            )}
                          </div>
                          <span className="font-mono-num font-semibold shrink-0">
                            {formatDisplay(it.lineTotal)}
                          </span>
                        </div>
                      ))}
                      <div className="flex justify-between font-bold text-xs pt-1 border-t border-violet-100 text-violet-900">
                        <span>{tr(language, 'ລວມເມນູຈອງ', 'Menu Total')}</span>
                        <span className="font-mono-num">{formatDisplay(preTotal)}</span>
                      </div>
                    </div>
                  )}

                  {(live?.note || prev?.note) && (
                    <div className="text-[11px] text-[#5C665E] bg-white border border-violet-100 rounded-lg px-2.5 py-1">
                      {tr(language, 'ໝາຍເຫດ:', 'Note:')} {live?.note || prev?.note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DraggableModal>

      {/* Enlarged Online Menu & Booking QR Modal */}
      <DraggableModal
        open={heroQrModalOpen}
        onClose={() => setHeroQrModalOpen(false)}
        storageKey="public_hero_qr_modal"
        maxWidthClass="max-w-sm"
        title={tr(language, 'QR ຈອງອອນລາຍ & ເປີດໜ້າເວັບ', 'Online Booking & Menu QR')}
        subtitle={
          language === 'lo'
            ? activeBranch?.nameLo || activeBranch?.name
            : activeBranch?.name || activeBranch?.nameLo
        }
      >
        <div className="flex flex-col items-center text-center space-y-3">
          {heroQrDataUrl && (
            <img
              src={heroQrDataUrl}
              alt="Online Menu & Booking QR"
              className="w-52 h-52 rounded-2xl border border-[#E5DFD3] p-1.5 bg-white shadow-sm"
            />
          )}
          <div className="text-xs text-[#5C665E] leading-relaxed">
            {tr(
              language,
              'ສະແກນ QR ນີ້ດ້ວຍກ້ອງມືຖືເພື່ອເປີດໜ້າເວັບອອນລາຍ ສັ່ງເຄື່ອງດື່ມ/ອາຫານ ຫຼື ຈອງໂຕະລ່ວງໜ້າໄດ້ທັນທີ.',
              'Scan this QR with any phone camera to open the online menu, order ahead, or book a table.'
            )}
          </div>
          {storefrontQrUrl && (
            <div className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] font-mono-num text-[10.5px] text-[#3E4740] break-all">
              {storefrontQrUrl}
            </div>
          )}
          <div className="w-full grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!storefrontQrUrl) return;
                try {
                  await navigator.clipboard.writeText(storefrontQrUrl);
                  setHeroQrCopied(true);
                  window.setTimeout(() => setHeroQrCopied(false), 2000);
                } catch {
                  // Ignore clipboard fallback
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#E5DFD3] bg-white hover:bg-[#FAF7F2] text-xs font-bold text-[#1A241E] cursor-pointer"
            >
              {heroQrCopied ? <Check className="w-3.5 h-3.5 text-[#14532D]" /> : <Copy className="w-3.5 h-3.5" />}
              {heroQrCopied ? tr(language, 'ກັອບປີ້ແລ້ວ', 'Copied') : tr(language, 'ກັອບປີ້ລິ້ງ', 'Copy Link')}
            </button>
            {heroQrDataUrl && (
              <a
                href={heroQrDataUrl}
                download={`lody-coffee-shop-qr-${effectiveBranchId}.png`}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#14532D] hover:bg-[#114224] text-xs font-bold text-white"
              >
                <Download className="w-3.5 h-3.5" />
                {tr(language, 'ດາວໂຫຼດ QR', 'Save QR')}
              </a>
            )}
          </div>
          <div className="w-full grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={async () => {
                if (!storefrontQrUrl) return;
                if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                  try {
                    await navigator.share({
                      title: settings?.businessName || 'Lody Coffee Shop',
                      url: storefrontQrUrl,
                    });
                    return;
                  } catch {
                    // Fallback to copy
                  }
                }
                try {
                  await navigator.clipboard.writeText(storefrontQrUrl);
                  setHeroQrCopied(true);
                  window.setTimeout(() => setHeroQrCopied(false), 2000);
                } catch {}
              }}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-[#14532D] cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              {tr(language, 'ແຊລິ້ງອອນລາຍ', 'Share Online')}
            </button>
            <button
              type="button"
              onClick={() => {
                setHeroQrModalOpen(false);
                openBookingModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-violet-300 bg-violet-50 hover:bg-violet-100 text-xs font-bold text-violet-800 cursor-pointer"
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              {tr(language, 'ຈອງໂຕະເລີຍ', 'Book Table')}
            </button>
          </div>
          {storefrontQrUrl && (
            <a
              href={storefrontQrUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] hover:bg-white text-xs font-bold text-[#1A241E]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {tr(language, 'ເປີດແທັບໃໝ່', 'Open Tab')}
            </a>
          )}
        </div>
      </DraggableModal>
    </div>
  );
};
