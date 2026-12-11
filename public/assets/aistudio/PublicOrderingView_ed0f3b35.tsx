import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, type Timestamp } from 'firebase/firestore';
import {
  ArrowDown,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Minus,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Truck,
  User,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import {
  labelOnlineOrderStatus,
  labelOrderType,
  labelPaymentMethod,
  labelPaymentStatus,
  labelProductDescription,
  labelReservationStatus,
  labelTableName,
  labelTableStatus,
  labelTableZone,
} from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import { db } from '../lib/firebase';
import type {
  OnlineOrder,
  OrderItemModifier,
  OrderLineItem,
  Product,
  PublicTable,
  TableReservation,
} from '../types/cafe';
import {
  formatDateDMY,
  formatDateTime,
  formatMoney,
  makeId,
  sortProductsByCategoryAndOrder,
  sortTablesByZoneAndNumber,
  sortZoneList,
} from '../utils/cafeMath';

interface MultiDraftEntry {
  qty: number;
  modifiers: OrderItemModifier[];
  note: string;
}

const MY_ONLINE_ORDERS_KEY = 'sabaibistro_my_online_orders_v1';
const MY_TABLE_RESERVATIONS_KEY = 'sabaibistro_my_table_reservations_v1';

function readStoredIdList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(x))
      : [];
  } catch {
    return [];
  }
}

function saveStoredIdList(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

function extractCreatedMs(raw: Record<string, unknown>): number {
  const ts = raw.createdAt as Timestamp | undefined;
  if (ts && typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof raw.createdAtMs === 'number') return raw.createdAtMs;
  return Date.now();
}

export function PublicOrderingView() {
  const {
    lang,
    setLang,
    setAppSurface,
    accessStatus,
    can,
    isOwner,
    settings,
    branches,
    categories,
    modifierGroups,
    products,
    publicTables,
    publicTableSlots,
    onlineOrders: staffOnlineOrders,
    tableReservations: staffReservations,
    placePublicOnlineOrder,
    placePublicTableReservation,
    toast,
    showToast,
  } = useCafe();

  const [branchId, setBranchId] = useState(branches[0]?.id || 'branch_vte');
  const [catFilter, setCatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<OrderLineItem[]>([]);

  // Multi-item quick order mode
  const [multiOrderMode, setMultiOrderMode] = useState(false);
  const [multiDrafts, setMultiDrafts] = useState<Record<string, MultiDraftEntry>>({});

  // Modifier picker state
  const [pickingProduct, setPickingProduct] = useState<Product | null>(null);
  const [pickingTarget, setPickingTarget] = useState<'cart' | 'multiDraft'>('cart');
  const [pickingQty, setPickingQty] = useState(1);
  const [selectedOpts, setSelectedOpts] = useState<Record<string, OrderItemModifier[]>>({});
  const [itemNote, setItemNote] = useState('');

  // Checkout state (Popup Online Food Order Bill Modal + Active Bills Modal)
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [showActiveBillsModal, setShowActiveBillsModal] = useState(false);
  const [orderType, setOrderType] = useState<'pickup' | 'delivery'>('pickup');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryVillage, setDeliveryVillage] = useState('');
  const [deliveryDistrict, setDeliveryDistrict] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer' | 'qr'>('qr');
  const [paymentRef, setPaymentRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Live Active Online Order Bills (multiple orders stored locally + real-time Firestore listener per order ID)
  const [myOrderIds, setMyOrderIds] = useState<string[]>(() => {
    const list = readStoredIdList(MY_ONLINE_ORDERS_KEY);
    try {
      const legacy = localStorage.getItem('sabaibistro_last_order_id');
      if (legacy && !list.includes(legacy)) return [legacy, ...list];
    } catch {
      // ignore
    }
    return list;
  });
  const [myOrdersMap, setMyOrdersMap] = useState<Record<string, OnlineOrder>>({});

  // Table Availability & Advance Table Reservations
  const [tableZoneFilter, setTableZoneFilter] = useState('all');
  const [checkDate, setCheckDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reservingTable, setReservingTable] = useState<PublicTable | null>(null);
  const [resDate, setResDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [resTime, setResTime] = useState('18:30');
  const [resGuests, setResGuests] = useState(2);
  const [resGuestName, setResGuestName] = useState('');
  const [resGuestPhone, setResGuestPhone] = useState('');
  const [resNote, setResNote] = useState('');
  const [resPreOrderItems, setResPreOrderItems] = useState<OrderLineItem[]>([]);
  const [resMenuSearch, setResMenuSearch] = useState('');
  const [resSubmitting, setResSubmitting] = useState(false);

  const [myReservationIds, setMyReservationIds] = useState<string[]>(() =>
    readStoredIdList(MY_TABLE_RESERVATIONS_KEY),
  );
  const [myReservationsMap, setMyReservationsMap] = useState<Record<string, TableReservation>>({});

  useEffect(() => {
    if (branches.length > 0 && (!branchId || !branches.some((b) => b.id === branchId))) {
      setBranchId(branches[0].id);
    }
  }, [branchId, branches]);

  // Subscribe live to each submitted online order ID stored on this device
  useEffect(() => {
    if (myOrderIds.length === 0) {
      setMyOrdersMap({});
      return;
    }
    const unsubs = myOrderIds.map((id) =>
      onSnapshot(
        doc(db, 'onlineOrders', id),
        (snap) => {
          if (snap.exists()) {
            const raw = snap.data() as Record<string, unknown>;
            const ord: OnlineOrder = {
              id: snap.id,
              ...(raw as Omit<OnlineOrder, 'id' | 'createdAtMs'>),
              createdAtMs: extractCreatedMs(raw),
            };
            setMyOrdersMap((prev) => ({ ...prev, [id]: ord }));
          }
        },
        () => {
          // ignore single-doc read error if cleaned up
        },
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [myOrderIds]);

  // Subscribe live to each table reservation ID stored on this device
  useEffect(() => {
    if (myReservationIds.length === 0) {
      setMyReservationsMap({});
      return;
    }
    const unsubs = myReservationIds.map((id) =>
      onSnapshot(
        doc(db, 'tableReservations', id),
        (snap) => {
          if (snap.exists()) {
            const raw = snap.data() as Record<string, unknown>;
            const r: TableReservation = {
              id: snap.id,
              ...(raw as Omit<TableReservation, 'id' | 'createdAtMs'>),
              createdAtMs: extractCreatedMs(raw),
            };
            setMyReservationsMap((prev) => ({ ...prev, [id]: r }));
          }
        },
        () => {
          // ignore
        },
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [myReservationIds]);

  // Merge local customer orders + branch active staff orders if signed-in staff is viewing webpage
  const activeOnlineOrderBills = useMemo(() => {
    const canSeeAllOnline =
      accessStatus === 'ready' && (isOwner || can('online_orders', 'view') || can('pos', 'view'));
    const combined = new Map<string, OnlineOrder>();
    for (const ord of Object.values(myOrdersMap)) {
      combined.set(ord.id, ord);
    }
    if (canSeeAllOnline) {
      for (const ord of staffOnlineOrders) {
        if (ord.branchId === branchId) {
          combined.set(ord.id, ord);
        }
      }
    }
    // Hide order once the store confirms it (status !== 'received') — newest on top!
    return Array.from(combined.values())
      .filter((o) => o.status === 'received')
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [accessStatus, branchId, can, isOwner, myOrdersMap, staffOnlineOrders]);

  const activeReservationsList = useMemo(() => {
    const canSeeAllTables =
      accessStatus === 'ready' && (isOwner || can('tables', 'view') || can('pos', 'view'));
    const combined = new Map<string, TableReservation>();
    for (const r of Object.values(myReservationsMap)) {
      combined.set(r.id, r);
    }
    if (canSeeAllTables) {
      for (const r of staffReservations) {
        if (r.branchId === branchId) {
          combined.set(r.id, r);
        }
      }
    }
    return Array.from(combined.values())
      .filter((r) => r.status !== 'completed' && r.status !== 'cancelled')
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [accessStatus, branchId, can, isOwner, myReservationsMap, staffReservations]);

  const activeBranch = branches.find((b) => b.id === branchId) || branches[0];

  const getBranchPrice = (p: Product): number => {
    const ov = p.branchOverrides?.[branchId];
    return ov?.price !== undefined ? ov.price : p.price;
  };

  const getDefaultRequiredModifiers = (prod: Product): OrderItemModifier[] => {
    const groups = modifierGroups.filter((g) => (prod.modifierGroupIds || []).includes(g.id));
    const defaults: OrderItemModifier[] = [];
    for (const g of groups) {
      if (g.required && g.options[0]) {
        defaults.push({
          groupName: lang === 'lo' ? g.nameLo : g.name,
          optionName: lang === 'lo' ? g.options[0].nameLo : g.options[0].name,
          priceDelta: g.options[0].priceDelta,
        });
      }
    }
    return defaults;
  };

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = products.filter((p) => {
      if (!p.isActive || !p.showOnline) return false;
      if (p.branchOverrides?.[branchId]?.isActive === false) return false;
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.nameLo.toLowerCase().includes(q);
    });
    return sortProductsByCategoryAndOrder(matched, categories);
  }, [branchId, catFilter, categories, products, search]);

  // Public Tables for selected branch
  const branchPublicTables = useMemo(() => {
    const filtered = publicTables.filter((t) => t.branchId === branchId);
    const byId = new Map(filtered.map((t) => [t.id, t]));
    return sortTablesByZoneAndNumber(
      filtered.map((t) => ({ ...t, posX: 0, posY: 0 })),
    )
      .map((t) => byId.get(t.id))
      .filter((t): t is PublicTable => Boolean(t));
  }, [branchId, publicTables]);

  const slotsForCheckDateByTable = useMemo(() => {
    const map = new Map<string, { time: string; guests: number; status: string }[]>();
    for (const sl of publicTableSlots) {
      if (sl.branchId !== branchId) continue;
      if (sl.status === 'cancelled' || sl.status === 'completed') continue;
      if (sl.date !== checkDate) continue;
      const arr = map.get(sl.tableId) || [];
      arr.push({ time: sl.time, guests: sl.guests, status: sl.status });
      map.set(sl.tableId, arr);
    }
    for (const [k, arr] of map.entries()) {
      arr.sort((a, b) => a.time.localeCompare(b.time));
      map.set(k, arr);
    }
    return map;
  }, [branchId, checkDate, publicTableSlots]);

  // Public view MUST hide occupied/billing tables AND tables with approved ('confirmed'/'seated') reservations
  const approvedTableIdsForCheckDate = useMemo(() => {
    const approved = new Set<string>();
    for (const sl of publicTableSlots) {
      if (sl.branchId !== branchId) continue;
      if (sl.date !== checkDate) continue;
      if (sl.status === 'confirmed' || sl.status === 'seated') {
        approved.add(sl.tableId);
      }
    }
    return approved;
  }, [branchId, checkDate, publicTableSlots]);

  const visibleAvailableTables = useMemo(
    () =>
      branchPublicTables.filter(
        (t) => t.status === 'available' && !approvedTableIdsForCheckDate.has(t.id),
      ),
    [approvedTableIdsForCheckDate, branchPublicTables],
  );

  const tableZones = useMemo(() => {
    const s = Array.from(new Set(visibleAvailableTables.map((t) => t.zone)));
    return [
      'all',
      ...sortZoneList(
        s,
        visibleAvailableTables.map((t) => ({ ...t, posX: 0, posY: 0 })),
      ),
    ];
  }, [visibleAvailableTables]);

  const filteredPublicTables = useMemo(
    () => visibleAvailableTables.filter((t) => tableZoneFilter === 'all' || t.zone === tableZoneFilter),
    [tableZoneFilter, visibleAvailableTables],
  );

  const availableTablesCount = visibleAvailableTables.length;

  const openProductModal = (prod: Product, target: 'cart' | 'multiDraft' = 'cart') => {
    const groups = modifierGroups.filter((g) => (prod.modifierGroupIds || []).includes(g.id));
    if (groups.length === 0 && target === 'cart') {
      addLineToCart(prod, [], '', 1);
      return;
    }

    const existingDraft = target === 'multiDraft' ? multiDrafts[prod.id] : undefined;
    const init: Record<string, OrderItemModifier[]> = {};
    for (const g of groups) {
      if (existingDraft) {
        const matched = existingDraft.modifiers.filter(
          (m) =>
            m.groupName === g.name ||
            m.groupName === g.nameLo ||
            g.options.some((o) => o.name === m.optionName || o.nameLo === m.optionName),
        );
        if (matched.length > 0) {
          init[g.id] = matched;
          continue;
        }
      }
      if (g.required && g.options[0]) {
        init[g.id] = [
          {
            groupName: lang === 'lo' ? g.nameLo : g.name,
            optionName: lang === 'lo' ? g.options[0].nameLo : g.options[0].name,
            priceDelta: g.options[0].priceDelta,
          },
        ];
      }
    }
    setSelectedOpts(init);
    setItemNote(existingDraft?.note || '');
    setPickingQty(existingDraft?.qty && existingDraft.qty > 0 ? existingDraft.qty : 1);
    setPickingTarget(target);
    setPickingProduct(prod);
  };

  const addLineToCart = (
    prod: Product,
    modifiers: OrderItemModifier[],
    note: string,
    qty = 1,
    silent = false,
  ) => {
    const safeQty = Math.max(1, qty);
    const modDelta = modifiers.reduce((s, m) => s + m.priceDelta, 0);
    const price = getBranchPrice(prod);
    setCart((prev) => [
      ...prev,
      {
        lineId: makeId('line'),
        productId: prod.id,
        name: prod.name,
        nameLo: prod.nameLo,
        station: prod.station,
        qty: safeQty,
        unitPrice: price,
        modifierDelta: modDelta,
        modifiers,
        note,
        sentToKitchen: false,
        cogsPerUnit: prod.cost,
      },
    ]);
    if (!silent) {
      showToast(
        lang === 'lo'
          ? `ເພີ່ມ ${safeQty > 1 ? `${safeQty}x ` : ''}${prod.nameLo} ເຂົ້າບິນແລ້ວ`
          : `Added ${safeQty > 1 ? `${safeQty}x ` : ''}${prod.name} to bill`,
        'success',
      );
    }
  };

  // Multi-order helpers
  const setMultiDraftQty = (prod: Product, nextQty: number) => {
    setMultiDrafts((prev) => {
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[prod.id];
        return copy;
      }
      const curr = prev[prod.id];
      return {
        ...prev,
        [prod.id]: {
          qty: nextQty,
          modifiers: curr ? curr.modifiers : getDefaultRequiredModifiers(prod),
          note: curr ? curr.note : '',
        },
      };
    });
  };

  const multiSelectedEntries = useMemo(() => {
    return Object.entries(multiDrafts)
      .filter(([, draft]) => draft.qty > 0)
      .map(([productId, draft]) => {
        const prod = products.find((p) => p.id === productId);
        return prod ? { prod, draft } : null;
      })
      .filter((x): x is { prod: Product; draft: MultiDraftEntry } => x !== null);
  }, [multiDrafts, products]);

  const multiTotalItems = useMemo(
    () => multiSelectedEntries.reduce((s, e) => s + e.draft.qty, 0),
    [multiSelectedEntries],
  );

  const multiTotalAmount = useMemo(
    () =>
      multiSelectedEntries.reduce((s, e) => {
        const modDelta = e.draft.modifiers.reduce((mSum, m) => mSum + m.priceDelta, 0);
        return s + e.draft.qty * (getBranchPrice(e.prod) + modDelta);
      }, 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [multiSelectedEntries, branchId],
  );

  const commitMultiDraftsToCart = () => {
    if (multiSelectedEntries.length === 0) return;
    const newLines: OrderLineItem[] = multiSelectedEntries.map(({ prod, draft }) => {
      const modDelta = draft.modifiers.reduce((s, m) => s + m.priceDelta, 0);
      return {
        lineId: makeId('line'),
        productId: prod.id,
        name: prod.name,
        nameLo: prod.nameLo,
        station: prod.station,
        qty: draft.qty,
        unitPrice: getBranchPrice(prod),
        modifierDelta: modDelta,
        modifiers: draft.modifiers,
        note: draft.note,
        sentToKitchen: false,
        cogsPerUnit: prod.cost,
      };
    });
    setCart((prev) => [...prev, ...newLines]);
    showToast(
      lang === 'lo'
        ? `ເພີ່ມ ${multiSelectedEntries.length} ເມນູ (${multiTotalItems} ລາຍການ) ເຂົ້າບິນສຳເລັດ`
        : `Added ${multiSelectedEntries.length} menu items (${multiTotalItems} qty) to bill`,
      'success',
    );
    setMultiDrafts({});
    setMultiOrderMode(false);
    setShowCheckoutModal(true);
  };

  const cartTotal = useMemo(
    () => cart.reduce((s, i) => s + i.qty * (i.unitPrice + i.modifierDelta), 0),
    [cart],
  );
  const cartQty = useMemo(() => cart.reduce((s, i) => s + i.qty, 0), [cart]);

  const scrollToSection = (sectionId: string) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      showToast(lang === 'lo' ? 'ກະລຸນາເລືອກເມນູກ່ອນສັ່ງ' : 'Please add menu items before placing order', 'error');
      return;
    }
    if (!customerName.trim()) {
      showToast(lang === 'lo' ? 'ກະລຸນາໃສ່ຊື່ລູກຄ້າ' : 'Please enter customer name', 'error');
      return;
    }
    if (customerPhone.trim().length < 4) {
      showToast(
        lang === 'lo' ? 'ກະລຸນາໃສ່ເບີໂທຕິດຕໍ່ (ຢ່າງໜ້ອຍ 4 ຕົວເລກ)' : 'Please enter a valid phone number (at least 4 digits)',
        'error',
      );
      return;
    }
    const targetBranchId = branches.some((b) => b.id === branchId && b.isActive)
      ? branchId
      : branches.find((b) => b.isActive)?.id || branchId;
    if (!targetBranchId) {
      showToast(lang === 'lo' ? 'ກະລຸນາເລືອກສາຂາຮ້ານກ່ອນ' : 'Please select a branch first', 'error');
      return;
    }
    if (orderType === 'delivery' && (!deliveryVillage.trim() || !deliveryDistrict.trim())) {
      showToast(
        lang === 'lo' ? 'ກະລຸນາລະບຸ ບ້ານ ແລະ ເມືອງ ທີ່ຈັດສົ່ງ' : 'Please enter Village and District for delivery',
        'error',
      );
      return;
    }
    const composedAddress =
      orderType === 'delivery'
        ? [
            deliveryVillage.trim()
              ? `${lang === 'lo' ? 'ບ້ານ' : 'Village'} ${deliveryVillage.trim()}`
              : '',
            deliveryDistrict.trim()
              ? `${lang === 'lo' ? 'ເມືອງ' : 'District'} ${deliveryDistrict.trim()}`
              : '',
            deliveryAddress.trim(),
          ]
            .filter(Boolean)
            .join(' · ')
        : '';
    setSubmitting(true);
    try {
      const placed = await placePublicOnlineOrder({
        branchId: targetBranchId,
        orderType,
        customerName,
        customerPhone,
        deliveryVillage: orderType === 'delivery' ? deliveryVillage : '',
        deliveryDistrict: orderType === 'delivery' ? deliveryDistrict : '',
        deliveryAddress: composedAddress,
        note: orderNote,
        items: cart,
        paymentMethod,
        paymentReference: paymentRef,
      });
      setCart([]);
      setMyOrdersMap((prev) => ({ ...prev, [placed.id]: placed }));
      setMyOrderIds((prev) => {
        const next = [placed.id, ...prev.filter((x) => x !== placed.id)];
        saveStoredIdList(MY_ONLINE_ORDERS_KEY, next);
        return next;
      });
      try {
        localStorage.setItem('sabaibistro_last_order_id', placed.id);
      } catch {
        // ignore
      }
      showToast(
        lang === 'lo' ? `ສັ່ງອາຫານສຳເລັດ #${placed.orderNumber}` : `Order placed #${placed.orderNumber}`,
        'success',
      );
      setShowCheckoutModal(false);
      setShowActiveBillsModal(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(
        lang === 'lo'
          ? `ສົ່ງອໍເດີບໍ່ສຳເລັດ (${msg}). ກະລຸນາກວດສອບອິນເຕີເນັດ ຫຼື ເບີໂທ ແລ້ວລອງໃໝ່.`
          : `Could not place online order: ${msg}`,
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenTableReservation = (tbl: PublicTable) => {
    setReservingTable(tbl);
    setResDate(checkDate || new Date().toISOString().slice(0, 10));
    setResTime('18:30');
    setResGuests(tbl.seats || 2);
    setResGuestName('');
    setResGuestPhone('');
    setResNote('');
    setResPreOrderItems([]);
    setResMenuSearch('');
  };

  const adjustResPreOrderQty = (prod: Product, delta: number) => {
    setResPreOrderItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx === -1) {
        if (delta <= 0) return prev;
        const defaultMods = getDefaultRequiredModifiers(prod);
        const modDelta = defaultMods.reduce((s, m) => s + m.priceDelta, 0);
        return [
          ...prev,
          {
            lineId: makeId('resline'),
            productId: prod.id,
            name: prod.name,
            nameLo: prod.nameLo,
            station: prod.station,
            qty: delta,
            unitPrice: getBranchPrice(prod),
            modifierDelta: modDelta,
            modifiers: defaultMods,
            sentToKitchen: false,
            cogsPerUnit: prod.cost,
          },
        ];
      }
      const nextQty = prev[idx].qty + delta;
      if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
      return prev.map((it, i) => (i === idx ? { ...it, qty: nextQty } : it));
    });
  };

  const resPreOrderTotal = useMemo(
    () => resPreOrderItems.reduce((s, i) => s + i.qty * (i.unitPrice + i.modifierDelta), 0),
    [resPreOrderItems],
  );

  const resMenuCatalog = useMemo(() => {
    const q = resMenuSearch.trim().toLowerCase();
    const matched = products.filter((p) => {
      if (!p.isActive || !p.showOnline) return false;
      if (p.branchOverrides?.[branchId]?.isActive === false) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.nameLo.toLowerCase().includes(q);
    });
    return sortProductsByCategoryAndOrder(matched, categories);
  }, [branchId, categories, products, resMenuSearch]);

  const handleSubmitTableReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reservingTable) return;
    if (!resGuestName.trim() || resGuestPhone.trim().length < 4 || !resDate || !resTime) {
      showToast(
        lang === 'lo'
          ? 'ກະລຸນາໃສ່ ຊື່, ເບີໂທ, ວັນທີ ແລະ ເວລາຈອງໃຫ້ຄົບຖ້ວນ'
          : 'Please enter name, phone, reservation date, and time',
        'error',
      );
      return;
    }
    setResSubmitting(true);
    try {
      const created = await placePublicTableReservation({
        branchId,
        table: reservingTable,
        guestName: resGuestName,
        guestPhone: resGuestPhone,
        date: resDate,
        time: resTime,
        guests: resGuests,
        note: resNote,
        preOrderItems: resPreOrderItems,
        preOrderCurrency: settings.baseCurrency,
      });
      setMyReservationsMap((prev) => ({ ...prev, [created.id]: created }));
      setMyReservationIds((prev) => {
        const next = [created.id, ...prev.filter((x) => x !== created.id)];
        saveStoredIdList(MY_TABLE_RESERVATIONS_KEY, next);
        return next;
      });
      setReservingTable(null);
      setResPreOrderItems([]);
      showToast(
        lang === 'lo'
          ? `ສົ່ງຄຳຂໍຈອງໂຕະ ${labelTableName(lang, created.tableName)} ສຳເລັດ (${created.reservationNumber})`
          : `Table reservation sent (${created.reservationNumber})`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(
        lang === 'lo'
          ? `ສົ່ງຄຳຂໍຈອງໂຕະບໍ່ສຳເລັດ: ${msg}`
          : `Failed to submit table reservation: ${msg}`,
        'error',
      );
    } finally {
      setResSubmitting(false);
    }
  };

  const tableStatusBadge = (status: PublicTable['status']) => {
    switch (status) {
      case 'available':
        return {
          cardCls: 'border-[#15803D]/35 bg-emerald-50/60',
          badgeCls: 'bg-emerald-100 text-[#15803D]',
        };
      case 'occupied':
        return {
          cardCls: 'border-amber-300 bg-amber-50/70',
          badgeCls: 'bg-amber-600 text-white',
        };
      case 'reserved':
        return {
          cardCls: 'border-indigo-300 bg-indigo-50/70',
          badgeCls: 'bg-indigo-950 text-white',
        };
      case 'billing':
        return {
          cardCls: 'border-red-300 bg-red-50/70',
          badgeCls: 'bg-red-600 text-white',
        };
      case 'cleaning':
        return {
          cardCls: 'border-sky-300 bg-sky-50/70',
          badgeCls: 'bg-sky-600 text-white',
        };
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1A241E]">
      {/* Restaurant Webpage Header (Single-line Navigation + Management Button) */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#E5DFD3]">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <BrandLogo size="md" />
            <div>
              <div className="text-sm font-bold text-[#1A241E]">
                {lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName}
              </div>
              <div className="text-[11px] text-[#526056] hidden sm:block">
                {activeBranch ? (lang === 'lo' ? activeBranch.nameLo : activeBranch.name) : ''}
              </div>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-1 text-xs font-semibold text-[#526056]">
            <button
              type="button"
              onClick={() => scrollToSection('menu')}
              className="px-3 py-2 rounded-lg hover:bg-[#FAF7F2] hover:text-[#14532D] cursor-pointer whitespace-nowrap"
            >
              {lang === 'lo' ? 'ເມນູ & ສັ່ງອາຫານ' : 'Menu & Order'}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('tables')}
              className="px-3 py-2 rounded-lg hover:bg-[#FAF7F2] hover:text-[#14532D] cursor-pointer whitespace-nowrap"
            >
              {lang === 'lo' ? 'ກວດໂຕະຫວ່າງ & ຈອງໂຕະ' : 'Tables & Reserve'}
            </button>
            <button
              type="button"
              onClick={() => setShowActiveBillsModal(true)}
              className="px-3 py-2 rounded-lg hover:bg-[#FAF7F2] hover:text-[#14532D] cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <span>{lang === 'lo' ? 'ລາຍການບິນອອນລາຍ' : 'Active Bills'}</span>
              {activeOnlineOrderBills.length + activeReservationsList.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono-num text-[10px] font-bold">
                  {activeOnlineOrderBills.length + activeReservationsList.length}
                </span>
              )}
            </button>
            {cartQty > 0 && (
              <button
                type="button"
                onClick={() => setShowCheckoutModal(true)}
                className="px-3 py-2 rounded-lg hover:bg-[#FAF7F2] hover:text-[#14532D] cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
              >
                <span>{lang === 'lo' ? 'ບິນສັ່ງອາຫານ' : 'Order Bill'}</span>
                <span className="px-1.5 py-0.5 rounded bg-[#14532D] text-white font-mono-num text-[10px] font-bold">
                  {cartQty}
                </span>
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {branches.length > 0 && (
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold cursor-pointer max-w-[140px] sm:max-w-none"
              >
                {branches
                  .filter((b) => b.isActive)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'lo' ? b.nameLo : b.name}
                    </option>
                  ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setLang(lang === 'lo' ? 'en' : 'lo')}
              className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
            >
              {lang === 'lo' ? 'EN' : 'ລາວ'}
            </button>

            <button
              type="button"
              onClick={() => setAppSurface('staff')}
              className="h-9 px-3.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] cursor-pointer inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ໜ້າຈັດການ' : 'Management'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 pt-6">
        <div className="relative rounded-2xl overflow-hidden border border-[#E5DFD3] min-h-[240px] sm:min-h-[280px]">
          <img
            src="/src/assets/images/hero_cafe_interior_1796122159320.jpg"
            alt={lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover absolute inset-0"
          />
          <div className="relative z-10 min-h-[240px] sm:min-h-[280px] bg-gradient-to-t from-[#1A241E]/90 via-[#1A241E]/55 to-[#1A241E]/25 flex flex-col justify-end p-6 sm:p-8 text-white">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
              {activeBranch
                ? `${lang === 'lo' ? activeBranch.nameLo : activeBranch.name} · ${activeBranch.openHours || '07:00 - 22:00'}${activeBranch.phone ? ` · 📞 ${activeBranch.phone}` : ''}`
                : ''}
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold mt-1">
              {lang === 'lo' ? settings.businessNameLo : settings.businessName}
            </h1>
            <p className="text-xs sm:text-sm text-white/90 mt-1.5 max-w-2xl">
              {lang === 'lo'
                ? 'ຍິນດີຕ້ອນຮັບສູ່ໜ້າເວັບຂອງຮ້ານ — ກວດເບິ່ງໂຕະຫວ່າງ, ຈອງໂຕະລ່ວງໜ້າ, ຫຼື ສັ່ງອາຫານ & ກາເຟສົດໃໝ່ອອນລາຍໄດ້ທັນທີ.'
                : settings.tagline || 'Check live table availability, book a table in advance, or order fresh coffee & Lao cuisine online.'}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 mt-4">
              <button
                type="button"
                onClick={() => scrollToSection('menu')}
                className="px-4 py-2 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Utensils className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ສັ່ງອາຫານອອນລາຍ' : 'Order Food & Drinks'}</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('tables')}
                className="px-4 py-2 rounded-xl bg-white/95 hover:bg-white text-[#1A241E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5 text-[#14532D]" />
                <span>{lang === 'lo' ? 'ກວດໂຕະຫວ່າງ & ຈອງໂຕະ' : 'Check & Reserve Table'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAppSurface('staff')}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#1A241E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ເຂົ້າສູ່ໜ້າຈັດການ' : 'Enter Management'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-6 space-y-10 pb-28">
        {/* SECTION 1: ONLINE MENU ORDERING (Full-width category row + full-width menu grid) */}
        <section id="menu" className="space-y-5 scroll-mt-20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ເມນູອາຫານ & ເຄື່ອງດື່ມອອນລາຍ' : 'Online Menu'}
              </h2>
              <p className="text-xs text-[#526056]">
                {lang === 'lo'
                  ? 'ເລືອກໝວດໝູ່ ຫຼື ກົດ "ສັ່ງຫຼາຍລາຍການ" ເພື່ອເພີ່ມຫຼາຍເມນູເຂົ້າບິນພ້ອມກັນ'
                  : 'Browse categories or use Multi-Item Order to add multiple dishes at once.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowActiveBillsModal(true)}
                className="px-3.5 py-2 rounded-xl border border-[#E5DFD3] bg-white hover:border-[#14532D] text-[#1A241E] text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <Clock className="w-3.5 h-3.5 text-[#14532D]" />
                <span>
                  {lang === 'lo'
                    ? 'ລາຍການບິນສັ່ງຈອງທາງອອນລາຍ (ລ່າສຸດຂຶ້ນກ່ອນ)'
                    : 'Active Online Bills (Newest First)'}
                </span>
                {activeOnlineOrderBills.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-white font-mono-num text-[11px] font-bold">
                    {activeOnlineOrderBills.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Full-width Category Row */}
          <div className="w-full bg-white border border-[#E5DFD3] rounded-2xl p-3 space-y-3">
            <div className="w-full flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className={`px-4 py-2 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
                  catFilter === 'all'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                {lang === 'lo' ? 'ທັງໝົດ' : 'All Menu'}
              </button>
              {categories
                .filter((c) => c.isActive)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatFilter(c.id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
                      catFilter === c.id
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                    }`}
                  >
                    {lang === 'lo' ? c.nameLo : c.name}
                  </button>
                ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1 border-t border-[#E5DFD3]">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#526056] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={lang === 'lo' ? 'ຄົ້ນຫາເມນູ...' : 'Search menu...'}
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs focus:outline-none focus:border-[#14532D]"
                />
              </div>

              <button
                type="button"
                onClick={() => setMultiOrderMode((v) => !v)}
                className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl text-xs font-bold border cursor-pointer shrink-0 ${
                  multiOrderMode
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-emerald-50 text-[#14532D] border-[#14532D] hover:bg-emerald-100'
                }`}
              >
                <ListChecks className="w-4 h-4" />
                <span>
                  {multiOrderMode
                    ? lang === 'lo'
                      ? 'ກັບໄປໜ້າຮູບເມນູ'
                      : 'Back to Cards'
                    : lang === 'lo'
                      ? 'ສັ່ງຫຼາຍລາຍການ (ເລືອກຫຼາຍເມນູເຂົ້າບິນ)'
                      : 'Multi-Item Order'}
                </span>
              </button>
            </div>
          </div>

          {/* Multi-Item Quick Select View */}
          {multiOrderMode ? (
            <div className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#1A241E]">
                    {lang === 'lo' ? 'ເລືອກຫຼາຍເມນູເຂົ້າບິນພ້ອມກັນ' : 'Select Multiple Menu Items Into Bill'}
                  </h3>
                  <p className="text-[11px] text-[#526056]">
                    {lang === 'lo'
                      ? 'ຕິກເລືອກ ຫຼື ກົດ + ເພື່ອເພີ່ມຈຳນວນຫຼາຍເມນູ ແລ້ວກົດ "ເພີ່ມທັງໝົດເຂົ້າບິນເລີຍ"'
                      : 'Check items or adjust quantities, then click "Add All to Bill"'}
                  </p>
                </div>
                {multiTotalItems > 0 && (
                  <button
                    type="button"
                    onClick={() => setMultiDrafts({})}
                    className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    {lang === 'lo' ? 'ລ້າງທີ່ເລືອກ' : 'Clear Selection'}
                  </button>
                )}
              </div>

              <div className="divide-y divide-[#E5DFD3]">
                {visibleProducts.map((prod) => {
                  const price = getBranchPrice(prod);
                  const draft = multiDrafts[prod.id];
                  const qty = draft?.qty || 0;
                  const isChecked = qty > 0;
                  const hasMods = (prod.modifierGroupIds || []).length > 0;
                  const modDelta = draft ? draft.modifiers.reduce((s, m) => s + m.priceDelta, 0) : 0;

                  return (
                    <div
                      key={prod.id}
                      className={`p-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-colors ${
                        isChecked ? 'bg-emerald-50/60' : 'hover:bg-[#FAF7F2]/60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setMultiDraftQty(prod, isChecked ? 0 : 1)}
                          aria-label={lang === 'lo' ? `ເລືອກ ${prod.nameLo}` : `Select ${prod.name}`}
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                            isChecked
                              ? 'bg-[#14532D] border-[#14532D] text-white'
                              : 'bg-white border-[#D6CFC2] text-transparent hover:border-[#14532D]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>

                        {prod.imageUrl ? (
                          <img
                            src={prod.imageUrl}
                            alt={prod.name}
                            className="w-12 h-12 rounded-xl object-cover border border-[#E5DFD3] shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-[#F3EDE2] flex items-center justify-center text-[#14532D]/40 shrink-0">
                            <Coffee className="w-5 h-5" />
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#1A241E] truncate">
                            {lang === 'lo' ? prod.nameLo : prod.name}
                          </div>
                          <div className="text-xs font-mono-num font-bold text-[#14532D]">
                            {formatMoney(price + modDelta, settings.baseCurrency)}
                          </div>
                          {isChecked && draft?.modifiers.length > 0 && (
                            <div className="text-[11px] text-[#526056] mt-0.5">
                              {draft.modifiers.map((m) => m.optionName).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 ml-9 sm:ml-0">
                        {hasMods && (
                          <button
                            type="button"
                            onClick={() => openProductModal(prod, 'multiDraft')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[11px] font-semibold text-[#526056] hover:border-[#14532D] hover:text-[#14532D] cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            <span>{lang === 'lo' ? 'ຕົວເລືອກ' : 'Options'}</span>
                          </button>
                        )}

                        <div className="flex items-center gap-1 bg-white border border-[#E5DFD3] rounded-xl p-0.5">
                          <button
                            type="button"
                            disabled={qty <= 0}
                            onClick={() => setMultiDraftQty(prod, qty - 1)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#1A241E] hover:bg-[#FAF7F2] disabled:opacity-35 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-mono-num font-bold">{qty}</span>
                          <button
                            type="button"
                            onClick={() => setMultiDraftQty(prod, qty + 1)}
                            className="w-7 h-7 rounded-lg bg-[#14532D] text-white flex items-center justify-center hover:bg-[#166534] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-4 bg-[#FAF7F2] border-t border-[#E5DFD3] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="font-bold text-[#1A241E]">
                    {lang === 'lo'
                      ? `ເລືອກແລ້ວ ${multiSelectedEntries.length} ເມນູ (${multiTotalItems} ລາຍການ)`
                      : `Selected ${multiSelectedEntries.length} items (${multiTotalItems} qty)`}
                  </div>
                  <div className="font-mono-num font-bold text-[#14532D] text-sm">
                    {formatMoney(multiTotalAmount, settings.baseCurrency)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={multiSelectedEntries.length === 0}
                  onClick={commitMultiDraftsToCart}
                  className="px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] disabled:opacity-45 cursor-pointer"
                >
                  {lang === 'lo'
                    ? `ເພີ່ມທັງໝົດເຂົ້າບິນເລີຍ (${multiTotalItems})`
                    : `Add All to Bill (${multiTotalItems})`}
                </button>
              </div>
            </div>
          ) : (
            /* Full-Width Product Grid (3 columns on mobile, 4 columns on tablet/desktop) */
            <div className="grid grid-cols-3 md:grid-cols-4 gap-2 sm:gap-4">
              {visibleProducts.map((prod) => {
                const price = getBranchPrice(prod);
                const inCartQty = cart
                  .filter((c) => c.productId === prod.id)
                  .reduce((s, c) => s + c.qty, 0);
                const hasMods = (prod.modifierGroupIds || []).length > 0;
                return (
                  <div
                    key={prod.id}
                    className="bg-white border border-[#E5DFD3] rounded-xl sm:rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#14532D] transition-colors"
                  >
                    <div>
                      <div className="relative">
                        {prod.imageUrl ? (
                          <div className="aspect-[4/3] bg-[#F3EDE2] overflow-hidden">
                            <img src={prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
                          </div>
                        ) : (
                          <div className="aspect-[4/3] bg-[#F3EDE2] flex items-center justify-center text-[#14532D]/40">
                            <Coffee className="w-6 h-6 sm:w-10 sm:h-10" />
                          </div>
                        )}
                        {inCartQty > 0 && (
                          <span className="absolute top-1.5 right-1.5 sm:top-3 sm:right-3 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg bg-[#14532D] text-white text-[9px] sm:text-[11px] font-bold font-mono-num shadow">
                            {lang === 'lo' ? `ໃນບິນ:${inCartQty}` : `x${inCartQty}`}
                          </span>
                        )}
                      </div>
                      <div className="p-2 sm:p-4">
                        <h3 className="text-[11px] sm:text-base font-bold text-[#1A241E] line-clamp-2 leading-tight">
                          {lang === 'lo' ? prod.nameLo : prod.name}
                        </h3>
                        {(prod.description || lang === 'lo') && (
                          <p className="hidden sm:block text-xs text-[#526056] mt-1 line-clamp-2">
                            {labelProductDescription(lang, prod.id, prod.description)}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="px-2 pb-2 sm:px-4 sm:pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2">
                      <span className="text-[11px] sm:text-base font-bold font-mono-num text-[#14532D] truncate">
                        {formatMoney(price, settings.baseCurrency)}
                      </span>
                      <div className="flex items-center justify-end gap-1 sm:gap-1.5">
                        {hasMods && (
                          <button
                            type="button"
                            onClick={() => addLineToCart(prod, getDefaultRequiredModifiers(prod), '', 1)}
                            title={lang === 'lo' ? 'ເພີ່ມເຂົ້າບິນດ່ວນ' : 'Quick add to bill'}
                            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-xl border border-[#14532D] text-[#14532D] hover:bg-emerald-50 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openProductModal(prod, 'cart')}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-[#14532D] text-white text-[10px] sm:text-xs font-semibold hover:bg-[#166534] cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                          <span>{lang === 'lo' ? (inCartQty > 0 ? 'ເພີ່ມ' : 'ສັ່ງ') : inCartQty > 0 ? 'More' : 'Add'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* SECTION 2: LIVE TABLE AVAILABILITY & ADVANCE TABLE RESERVATIONS */}
        <section id="tables" className="space-y-5 scroll-mt-20">
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-4">
              <div>
                <h2 className="text-lg font-bold text-[#1A241E] flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-[#14532D]" />
                  <span>
                    {lang === 'lo'
                      ? 'ກວດສອບໂຕະຫວ່າງ & ຈອງໂຕະລ່ວງໜ້າອອນລາຍ'
                      : 'Table Availability & Online Advance Reservation'}
                  </span>
                </h2>
                <p className="text-xs text-[#526056] mt-0.5">
                  {lang === 'lo'
                    ? 'ເບິ່ງສະຖານະໂຕະຫວ່າງແບບສົດ ແລະ ກົດຈອງໂຕະພ້ອມລະບຸວັນທີ-ເວລາທີ່ຈະເຂົ້າມາໃຊ້ ແລະ ຈຳນວນຄົນ'
                    : 'Check live table availability and book in advance with date, time, and guest count.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="px-3 py-1.5 rounded-lg bg-emerald-100 text-[#15803D] font-mono-num">
                  {lang === 'lo' ? `ໂຕະຫວ່າງພ້ອມຈອງ: ${availableTablesCount}` : `Available Tables: ${availableTablesCount}`}
                </span>
              </div>
            </div>

            {/* Zone & Date Checker Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {tableZones.map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setTableZoneFilter(z)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                      tableZoneFilter === z
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#526056] hover:text-[#1A241E]'
                    }`}
                  >
                    {z === 'all' ? (lang === 'lo' ? 'ທຸກໂຊນ' : 'All Zones') : labelTableZone(lang, z)}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-[#526056]">
                  {lang === 'lo' ? 'ກວດເບິ່ງສຳລັບວັນທີ:' : 'Check Date:'}
                </label>
                <input
                  type="date"
                  value={checkDate}
                  onChange={(e) => setCheckDate(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold"
                />
              </div>
            </div>

            {/* Public Tables Grid (ONLY genuinely available tables, hiding occupied/billing & approved reserved tables) */}
            {filteredPublicTables.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#526056]">
                {lang === 'lo'
                  ? 'ຂໍອະໄພ: ປັດຈຸບັນບໍ່ມີໂຕະຫວ່າງໃນໂຊນ ຫຼື ວັນທີທີ່ເລືອກ.'
                  : 'No available tables for the selected zone or date right now.'}
              </div>
            ) : (
              <div className="grid grid-cols-3 md:grid-cols-4 gap-2 sm:gap-3.5">
                {filteredPublicTables.map((tbl) => {
                  const style = tableStatusBadge(tbl.status);
                  const pendingDateSlots = (slotsForCheckDateByTable.get(tbl.id) || []).filter(
                    (sl) => sl.status === 'pending',
                  );
                  return (
                    <div
                      key={tbl.id}
                      className={`border rounded-xl p-2 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-3 ${style.cardCls}`}
                    >
                      <div className="flex items-start justify-between gap-1 sm:gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] sm:text-sm font-bold text-[#1A241E] truncate">
                            {labelTableName(lang, tbl.name)}
                          </div>
                          <div className="text-[9px] sm:text-[11px] text-[#526056] flex flex-wrap items-center gap-1 mt-0.5">
                            <span className="font-mono-num font-semibold">{tbl.code}</span>
                            <span className="hidden sm:inline">·</span>
                            <span className="hidden sm:inline">{labelTableZone(lang, tbl.zone)}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5 font-semibold text-[#1A241E]">
                              <Users className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                              <span className="font-mono-num">
                                {tbl.seats} {lang === 'lo' ? 'ຄົນ' : 'seats'}
                              </span>
                            </span>
                          </div>
                        </div>
                        <span className={`px-1.5 sm:px-2 py-0.5 rounded-md text-[9px] sm:text-[11px] font-bold shrink-0 ${style.badgeCls}`}>
                          {labelTableStatus(lang, tbl.status)}
                        </span>
                      </div>

                      {pendingDateSlots.length > 0 ? (
                        <div className="bg-amber-50 border border-amber-200 rounded-lg px-1.5 sm:px-2.5 py-1 sm:py-2 text-[9px] sm:text-[11px] text-amber-900 space-y-0.5 sm:space-y-1">
                          <div className="font-bold truncate">
                            {lang === 'lo' ? 'ລໍຖ້າຢືນຢັນ:' : 'Pending:'}
                          </div>
                          {pendingDateSlots.map((sl, idx) => (
                            <div key={idx} className="font-mono-num truncate">
                              ⏳ {sl.time} · {sl.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="hidden sm:block text-[11px] text-[#526056]">
                          {lang === 'lo'
                            ? '✓ ຫວ່າງພ້ອມໃຫ້ບໍລິການ · ສາມາດຈອງລ່ວງໜ້າໄດ້'
                            : '✓ Available · Ready for advance booking'}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenTableReservation(tbl)}
                        className="w-full py-1.5 sm:py-2 px-1.5 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-[10px] sm:text-xs font-bold cursor-pointer truncate"
                      >
                        {lang === 'lo' ? 'ຈອງໂຕະ' : 'Reserve'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Active Customer / Branch Table Reservations Display */}
            {activeReservationsList.length > 0 && (
              <div className="border-t border-[#E5DFD3] pt-4 space-y-3">
                <h3 className="text-sm font-bold text-[#1A241E]">
                  {lang === 'lo'
                    ? 'ລາຍການຈອງໂຕະລ່ວງໜ້າທີ່ບັນທຶກແລ້ວ'
                    : 'Your Advance Table Reservations'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeReservationsList.map((r) => (
                    <div
                      key={r.id}
                      className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-[#E5DFD3] pb-2">
                        <span className="font-mono-num font-bold text-[#1A241E]">
                          {r.reservationNumber} · {labelTableName(lang, r.tableName)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            r.status === 'confirmed'
                              ? 'bg-emerald-100 text-[#15803D]'
                              : r.status === 'seated'
                                ? 'bg-indigo-100 text-indigo-900'
                                : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {labelReservationStatus(lang, r.status)}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-bold text-[#1A241E] flex flex-wrap items-center gap-2">
                          <span>👤 {r.guestName}</span>
                          <span className="font-mono-num text-[#526056]">📞 {r.guestPhone}</span>
                        </div>
                        <div className="text-[11px] text-[#526056] font-mono-num">
                          🕒 {lang === 'lo' ? 'ສົ່ງຄຳຂໍຈອງ:' : 'Requested:'} {formatDateTime(r.createdAtMs, lang)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 text-[#14532D] font-semibold font-mono-num">
                          <span>📅 {lang === 'lo' ? 'ຈະເຂົ້າມາກິນ:' : 'Dining:'} {formatDateDMY(r.date)}</span>
                          <span>⏰ {r.time}</span>
                          <span>👥 {r.guests} {lang === 'lo' ? 'ຄົນ' : 'guests'}</span>
                        </div>
                        {r.preOrderItems && r.preOrderItems.length > 0 && (
                          <div className="bg-white border border-emerald-200 rounded-lg p-2 space-y-1 mt-1">
                            <div className="flex items-center justify-between text-[11px] font-bold text-[#14532D]">
                              <span>
                                {lang === 'lo'
                                  ? `🍽️ ເມນູທີ່ສັ່ງຈອງລ່ວງໜ້າ (${r.preOrderItems.length})`
                                  : `🍽️ Pre-ordered Items (${r.preOrderItems.length})`}
                              </span>
                              <span className="font-mono-num">
                                {formatMoney(r.preOrderTotal || 0, r.preOrderCurrency || settings.baseCurrency)}
                              </span>
                            </div>
                            {r.preOrderItems.map((it) => (
                              <div key={it.lineId} className="text-[11px] text-[#1A241E] flex justify-between">
                                <span>
                                  <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                                </span>
                                <span className="font-mono-num text-[#526056]">
                                  {formatMoney(it.qty * (it.unitPrice + it.modifierDelta), r.preOrderCurrency || settings.baseCurrency)}
                                </span>
                              </div>
                            ))}
                            <div className="text-[10px] text-amber-800 bg-amber-50 rounded px-1.5 py-0.5">
                              {lang === 'lo'
                                ? '⏰ ຄົວຈະແຈ້ງເຕືອນເລີ່ມປຸງແຕ່ງ ~1 ຊມ ກ່ອນເວລາເຂົ້າມາກິນ'
                                : '⏰ Kitchen notified ~1 hr before dining time'}
                            </div>
                          </div>
                        )}
                        {r.note && <div className="text-[11px] text-[#526056]">* {r.note}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Floating Bottom Cart Popup Trigger Bar */}
      {cartQty > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md">
          <button
            type="button"
            onClick={() => setShowCheckoutModal(true)}
            className="w-full px-5 py-3.5 rounded-2xl bg-[#14532D] text-white shadow-xl flex items-center justify-between text-sm font-bold hover:bg-[#166534] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              <span>
                {lang === 'lo' ? `ເປີດໃບບິນສັ່ງອາຫານ (${cartQty} ລາຍການ)` : `Open Order Bill (${cartQty} items)`}
              </span>
            </span>
            <span className="font-mono-num inline-flex items-center gap-1.5">
              <span>{formatMoney(cartTotal, settings.baseCurrency)}</span>
              <ArrowDown className="w-4 h-4 rotate-180" />
            </span>
          </button>
        </div>
      )}

      {/* Popup Modal 1: Active Submitted Online Order Bills (Newest First) */}
      {showActiveBillsModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setShowActiveBillsModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E5DFD3] rounded-2xl max-w-3xl w-full p-5 sm:p-6 space-y-4 max-h-[88vh] flex flex-col"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5DFD3] pb-3 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-[#1A241E] flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#14532D]" />
                  <span>
                    {lang === 'lo'
                      ? 'ລາຍການບິນສັ່ງຈອງທາງອອນລາຍ (ລ່າສຸດຂຶ້ນກ່ອນ)'
                      : 'Active Online Order Bills (Newest First)'}
                  </span>
                  {activeOnlineOrderBills.length + activeReservationsList.length > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-[#14532D] text-white text-xs font-mono-num">
                      {activeOnlineOrderBills.length + activeReservationsList.length}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-[#526056] mt-0.5">
                  {lang === 'lo'
                    ? 'ເມື່ອຮ້ານກົດຢືນຢັນອໍເດີແລ້ວ ລາຍການຈະຫາຍອອກຈາກໜ້ານີ້ອັດຕະໂນມັດ'
                    : 'Submitted online orders appear newest-first until confirmed by the restaurant.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowActiveBillsModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#FAF7F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 pr-1">
              {activeOnlineOrderBills.length === 0 && activeReservationsList.length === 0 ? (
                <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-8 text-center text-xs text-[#526056]">
                  {lang === 'lo'
                    ? 'ຍັງບໍ່ມີບິນສັ່ງອອນລາຍ ຫຼື ການຈອງໂຕະທີ່ກຳລັງດຳເນີນການຢູ່.'
                    : 'No active submitted online order bills or reservations right now.'}
                </div>
              ) : (
                <>
                  {activeOnlineOrderBills.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {activeOnlineOrderBills.map((ord) => {
                    const isDelivery = ord.orderType === 'delivery';
                    return (
                      <div
                        key={ord.id}
                        className={`rounded-2xl p-4 space-y-3 border-l-4 border ${
                          isDelivery
                            ? 'border-amber-200 border-l-amber-500 bg-amber-50/40'
                            : 'border-sky-200 border-l-sky-600 bg-sky-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 border-b border-black/10 pb-2.5">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <CheckCircle2 className="w-4 h-4 text-[#14532D]" />
                              <span className="font-mono-num font-bold text-sm text-[#1A241E]">
                                {ord.orderNumber}
                              </span>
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
                            </div>
                            <div className="text-[11px] text-[#526056] font-mono-num mt-0.5">
                              {formatDateTime(ord.createdAtMs, lang)}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="inline-block px-2 py-0.5 rounded-lg bg-white border border-[#14532D]/25 text-[#14532D] text-[11px] font-bold">
                              {labelOnlineOrderStatus(lang, ord.status)}
                            </span>
                            <div className="font-mono-num font-bold text-sm text-[#14532D] mt-1">
                              {formatMoney(ord.netTotal, ord.currency)}
                            </div>
                          </div>
                        </div>

                        <div className="text-xs text-[#526056] space-y-1">
                          <div className="font-semibold text-[#1A241E] flex flex-wrap items-center gap-3">
                            <span className="inline-flex items-center gap-1">
                              <User className="w-3.5 h-3.5 text-[#14532D]" /> {ord.customerName}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono-num text-[#526056]">
                              <Phone className="w-3.5 h-3.5" /> {ord.customerPhone}
                            </span>
                          </div>
                          {(ord.deliveryAddress || ord.deliveryVillage || ord.deliveryDistrict) && (
                            <div className="flex items-start gap-1">
                              <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                              <span>{ord.deliveryAddress}</span>
                            </div>
                          )}
                          <div className="text-[11px]">
                            {labelPaymentMethod(lang, ord.paymentMethod)} ·{' '}
                            <span
                              className={
                                ord.paymentStatus === 'verified' ? 'font-bold text-[#15803D]' : 'text-amber-700 font-semibold'
                              }
                            >
                              {labelPaymentStatus(lang, ord.paymentStatus)}
                            </span>
                          </div>
                        </div>

                        <div className="bg-white border border-[#E5DFD3] rounded-xl p-2.5 space-y-1 text-xs">
                          {ord.items.map((it) => (
                            <div key={it.lineId} className="flex justify-between gap-2">
                              <span>
                                <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                                {it.modifiers.length > 0 && (
                                  <span className="text-[#526056]"> ({it.modifiers.map((m) => m.optionName).join(', ')})</span>
                                )}
                              </span>
                              <span className="font-mono-num font-semibold">
                                {formatMoney(it.qty * (it.unitPrice + it.modifierDelta), ord.currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                  )}

                  {activeReservationsList.length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-[#E5DFD3]">
                      <div className="text-xs font-bold text-[#1A241E]">
                        {lang === 'lo' ? 'ລາຍການຈອງໂຕະອອນລາຍ' : 'Online Table Reservations'} ({activeReservationsList.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {activeReservationsList.map((r) => (
                          <div key={r.id} className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono-num font-bold text-[#14532D]">
                                {r.reservationNumber} · {labelTableName(lang, r.tableName)}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] font-bold">
                                {labelReservationStatus(lang, r.status)}
                              </span>
                            </div>
                            <div className="font-semibold text-[#1A241E]">
                              {r.guestName} · <span className="font-mono-num text-[#526056]">{r.guestPhone}</span>
                            </div>
                            <div className="text-[11px] font-mono-num text-[#14532D]">
                              {formatDateDMY(r.date)} · {r.time} · {r.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
                            </div>
                            {r.preOrderItems && r.preOrderItems.length > 0 && (
                              <div className="text-[11px] text-[#526056] font-mono-num">
                                {lang === 'lo' ? 'ອາຫານຈອງລ່ວງໜ້າ:' : 'Pre-order:'} {r.preOrderItems.length}{' '}
                                {lang === 'lo' ? 'ລາຍການ' : 'items'} ·{' '}
                                {formatMoney(r.preOrderTotal || 0, r.preOrderCurrency || settings.baseCurrency)}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Popup Modal 2: Online Order Bill / Checkout Form */}
      {showCheckoutModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setShowCheckoutModal(false)}
        >
          <form
            onSubmit={handleCheckout}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E5DFD3] rounded-2xl max-w-4xl w-full p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] pb-3.5">
              <div>
                <h2 className="text-lg font-bold text-[#1A241E] flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-[#14532D]" />
                  <span>{lang === 'lo' ? 'ບິນສັ່ງອາຫານອອນລາຍ' : 'Your Online Order Bill'}</span>
                </h2>
                <p className="text-xs text-[#526056]">
                  {lang === 'lo' ? `${cartQty} ລາຍການໃນບິນ` : `${cartQty} item(s) in bill`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    {lang === 'lo' ? 'ລ້າງບິນ' : 'Clear Bill'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCheckoutModal(false)}
                  className="p-1.5 rounded-lg hover:bg-[#FAF7F2] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <ShoppingBag className="w-9 h-9 text-[#526056]/40 mx-auto" />
                <p className="text-xs text-[#526056]">
                  {lang === 'lo'
                    ? 'ຍັງບໍ່ມີລາຍການໃນບິນ. ເລືອກເມນູຈາກໜ້າຫຼັກ ຫຼື ກົດ "ສັ່ງຫຼາຍລາຍການ (ເລືອກຫຼາຍເມນູເຂົ້າບິນ)".'
                    : 'Your bill is empty. Select items from the menu.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 space-y-2.5">
                  <div className="text-xs font-bold text-[#1A241E]">
                    {lang === 'lo' ? 'ລາຍການອາຫານທີ່ເລືອກ' : 'Selected Items'}
                  </div>
                  <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                    {cart.map((item) => (
                      <div
                        key={item.lineId}
                        className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {lang === 'lo' ? item.nameLo : item.name}
                          </div>
                          {item.modifiers.length > 0 && (
                            <div className="text-[11px] text-[#526056]">
                              {item.modifiers.map((m) => m.optionName).join(', ')}
                            </div>
                          )}
                          {item.note && <div className="text-[11px] text-amber-700">* {item.note}</div>}
                          <div className="text-xs font-mono-num text-[#14532D] font-semibold mt-0.5">
                            {formatMoney(item.qty * (item.unitPrice + item.modifierDelta), settings.baseCurrency)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((x) =>
                                  x.lineId === item.lineId ? { ...x, qty: Math.max(1, x.qty - 1) } : x,
                                ),
                              )
                            }
                            className="w-7 h-7 rounded-lg border border-[#E5DFD3] bg-white flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono-num text-xs font-bold w-5 text-center">{item.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((x) => (x.lineId === item.lineId ? { ...x, qty: x.qty + 1 } : x)),
                              )
                            }
                            className="w-7 h-7 rounded-lg border border-[#E5DFD3] bg-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCart((prev) => prev.filter((x) => x.lineId !== item.lineId))}
                            className="p-1.5 text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-3.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setOrderType('pickup')}
                      className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        orderType === 'pickup'
                          ? 'border-sky-700 bg-sky-700 text-white'
                          : 'border-[#E5DFD3] text-[#1A241E] hover:border-sky-600'
                      }`}
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{lang === 'lo' ? 'ມາຮັບຢູ່ຮ້ານ' : 'Store Pickup'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderType('delivery')}
                      className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        orderType === 'delivery'
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-[#E5DFD3] text-[#1A241E] hover:border-amber-500'
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>{lang === 'lo' ? 'ຈັດສົ່ງ' : 'Delivery'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder={lang === 'lo' ? 'ຊື່ລູກຄ້າ *' : 'Your Name *'}
                      className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
                    />
                    <input
                      type="tel"
                      required
                      minLength={4}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder={lang === 'lo' ? 'ເບີໂທຕິດຕໍ່ (4 ຕົວຂຶ້ນໄປ) *' : 'Phone Number (4+ digits) *'}
                      className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
                    />
                  </div>

                  {orderType === 'delivery' && (
                    <div className="space-y-2 bg-amber-50/50 border border-amber-200 rounded-xl p-3">
                      <div className="text-[11px] font-bold text-amber-900">
                        {lang === 'lo'
                          ? 'ທີ່ຢູ່ຈັດສົ່ງ (ບ້ານ / ເມືອງ / ເມືອງໃກ້ຄຽງ)'
                          : 'Delivery Address (Village & District / Nearby Districts)'}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={deliveryVillage}
                          onChange={(e) => setDeliveryVillage(e.target.value)}
                          placeholder={lang === 'lo' ? 'ບ້ານໃດ *' : 'Village *'}
                          className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                        />
                        <div>
                          <input
                            type="text"
                            required
                            list="nearby-districts-list"
                            value={deliveryDistrict}
                            onChange={(e) => setDeliveryDistrict(e.target.value)}
                            placeholder={lang === 'lo' ? 'ເມືອງໃດ (ສົ່ງເມືອງໃກ້ຄຽງໄດ້) *' : 'District *'}
                            className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                          />
                          <datalist id="nearby-districts-list">
                            <option value="ຈັນທະບູລີ" />
                            <option value="ສີສັດຕະນາກ" />
                            <option value="ໄຊເສດຖາ" />
                            <option value="ສີໂຄດຕະບອງ" />
                            <option value="ຫາດຊາຍຟອງ" />
                            <option value="ໄຊທານີ" />
                            <option value="ນາຊາຍທອງ" />
                            <option value="ປາກງື່ມ" />
                          </datalist>
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder={
                          lang === 'lo'
                            ? 'ຮ່ອມ / ເຮືອນເລກທີ / ຈຸດສັງເກດ (ຖ້າມີ)'
                            : 'Street / House # / Landmark (optional)'
                        }
                        className="w-full p-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder={lang === 'lo' ? 'ໝາຍເຫດເຖິງຮ້ານ...' : 'Order note...'}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
                  />

                  <div className="space-y-2 border-t border-[#E5DFD3] pt-3">
                    <div className="text-xs font-bold">
                      {lang === 'lo' ? 'ວິທີຊຳລະເງິນ (ພະນັກງານຈະກວດສອບ)' : 'Payment Method'}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['qr', 'bank_transfer', 'cash'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPaymentMethod(m)}
                          className={`py-2 rounded-lg border text-[11px] font-semibold uppercase cursor-pointer ${
                            paymentMethod === m
                              ? 'border-[#14532D] bg-emerald-50 text-[#14532D]'
                              : 'border-[#E5DFD3]'
                          }`}
                        >
                          {labelPaymentMethod(lang, m)}
                        </button>
                      ))}
                    </div>
                    {paymentMethod !== 'cash' && (
                      <input
                        type="text"
                        value={paymentRef}
                        onChange={(e) => setPaymentRef(e.target.value)}
                        placeholder={lang === 'lo' ? 'ເລກອ້າງອີງການໂອນ / QR (ຖ້າມີ)' : 'Transfer / QR Reference'}
                        className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
                      />
                    )}
                  </div>

                  <div className="border-t border-[#E5DFD3] pt-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ລວມທັງໝົດ' : 'Total'}</div>
                      <div className="font-mono-num font-bold text-xl text-[#14532D]">
                        {formatMoney(cartTotal, settings.baseCurrency)}
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-6 py-3 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#166534] cursor-pointer disabled:opacity-50"
                    >
                      {submitting
                        ? lang === 'lo'
                          ? 'ກຳລັງສົ່ງອໍເດີ...'
                          : 'Submitting...'
                        : lang === 'lo'
                          ? 'ຢືນຢັນສັ່ງອາຫານ'
                          : 'Place Order'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Modifier Picker Modal (Vertical single-column option stacking incl. Milk Choice) */}
      {pickingProduct && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DFD3] rounded-2xl max-w-md w-full p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold">{lang === 'lo' ? pickingProduct.nameLo : pickingProduct.name}</h3>
                <div className="text-xs font-mono-num text-[#14532D] font-semibold">
                  {formatMoney(getBranchPrice(pickingProduct), settings.baseCurrency)}
                </div>
              </div>
              <button type="button" onClick={() => setPickingProduct(null)} className="p-1.5 rounded-lg hover:bg-[#FAF7F2]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {modifierGroups
              .filter((g) => (pickingProduct.modifierGroupIds || []).includes(g.id))
              .map((grp) => {
                const chosen = selectedOpts[grp.id] || [];
                return (
                  <div key={grp.id} className="space-y-2">
                    <div className="text-xs font-bold text-[#1A241E]">
                      {lang === 'lo' ? grp.nameLo : grp.name}
                      {grp.required && <span className="text-red-600 ml-1">*</span>}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {grp.options.map((opt) => {
                        const isSelected = chosen.some(
                          (c) => c.optionName === opt.name || c.optionName === opt.nameLo,
                        );
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              const nextMod: OrderItemModifier = {
                                groupName: lang === 'lo' ? grp.nameLo : grp.name,
                                optionName: lang === 'lo' ? opt.nameLo : opt.name,
                                priceDelta: opt.priceDelta,
                              };
                              setSelectedOpts((prev) => {
                                if (grp.multiSelect) {
                                  const curr = prev[grp.id] || [];
                                  return {
                                    ...prev,
                                    [grp.id]: isSelected
                                      ? curr.filter((x) => x.optionName !== opt.name && x.optionName !== opt.nameLo)
                                      : [...curr, nextMod],
                                  };
                                }
                                if (!grp.required && isSelected) {
                                  const copy = { ...prev };
                                  delete copy[grp.id];
                                  return copy;
                                }
                                return { ...prev, [grp.id]: [nextMod] };
                              });
                            }}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                              isSelected
                                ? 'border-[#14532D] bg-emerald-50 font-semibold text-[#14532D]'
                                : 'border-[#E5DFD3] hover:border-[#14532D]'
                            }`}
                          >
                            <span>{lang === 'lo' ? opt.nameLo : opt.name}</span>
                            {opt.priceDelta > 0 && (
                              <span className="font-mono-num text-[11px] font-semibold">
                                +{formatMoney(opt.priceDelta, settings.baseCurrency)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

            <input
              type="text"
              value={itemNote}
              onChange={(e) => setItemNote(e.target.value)}
              placeholder={lang === 'lo' ? 'ໝາຍເຫດເພີ່ມເຕີມ (ເຊັ່ນ ຫວານໜ້ອຍ)...' : 'Special instructions...'}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
            />

            <div className="flex items-center gap-2.5">
              <div className="flex items-center border border-[#E5DFD3] rounded-xl bg-[#FAF7F2] h-10 px-1">
                <button
                  type="button"
                  onClick={() => setPickingQty((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 flex items-center justify-center text-[#1A241E] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center text-xs font-mono-num font-bold">{pickingQty}</span>
                <button
                  type="button"
                  onClick={() => setPickingQty((q) => q + 1)}
                  className="w-8 h-8 flex items-center justify-center text-[#1A241E] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const flatMods = Object.values(selectedOpts).flat();
                  if (pickingTarget === 'multiDraft') {
                    setMultiDrafts((prev) => ({
                      ...prev,
                      [pickingProduct.id]: {
                        qty: pickingQty,
                        modifiers: flatMods,
                        note: itemNote,
                      },
                    }));
                  } else {
                    addLineToCart(pickingProduct, flatMods, itemNote, pickingQty);
                  }
                  setPickingProduct(null);
                }}
                className="flex-1 h-10 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
              >
                {pickingTarget === 'multiDraft'
                  ? lang === 'lo'
                    ? 'ບັນທຶກຕົວເລືອກ'
                    : 'Save Options'
                  : lang === 'lo'
                    ? `ເພີ່ມເຂົ້າບິນ (${pickingQty})`
                    : `Add to Bill (${pickingQty})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Advance Table Reservation Modal */}
      {reservingTable && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setReservingTable(null)}
        >
          <form
            onSubmit={handleSubmitTableReservation}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E5DFD3] rounded-2xl max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between border-b border-[#E5DFD3] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ຈອງໂຕະລ່ວງໜ້າອອນລາຍ' : 'Reserve Table in Advance'}
                </h3>
                <p className="text-xs text-[#14532D] font-semibold mt-0.5">
                  {labelTableName(lang, reservingTable.name)} ({reservingTable.code}) ·{' '}
                  {labelTableZone(lang, reservingTable.zone)} · {reservingTable.seats}{' '}
                  {lang === 'lo' ? 'ບ່ອນນັ່ງ' : 'seats'}
                </p>
                <p className="text-[11px] text-[#526056] font-mono-num mt-0.5">
                  🕒 {lang === 'lo' ? 'ວັນທີ-ເວລາສົ່ງຄຳຂໍຈອງ:' : 'Request Date/Time:'}{' '}
                  {formatDateTime(Date.now(), lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReservingTable(null)}
                className="p-1.5 rounded-lg hover:bg-[#FAF7F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ວັນທີຈະເຂົ້າມາກິນ / ໃຊ້ໂຕະ *' : 'Dining Date *'}
                </label>
                <input
                  type="date"
                  required
                  value={resDate}
                  onChange={(e) => setResDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເວລາຈະເຂົ້າມາກິນ / ໃຊ້ໂຕະ *' : 'Arrival Time *'}
                </label>
                <input
                  type="time"
                  required
                  value={resTime}
                  onChange={(e) => setResTime(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຈຳນວນຈັກຄົນ *' : 'Number of Guests *'}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={40}
                  value={resGuests}
                  onChange={(e) => setResGuests(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເບີໂທຕິດຕໍ່ *' : 'Phone Number *'}
                </label>
                <input
                  type="tel"
                  required
                  value={resGuestPhone}
                  onChange={(e) => setResGuestPhone(e.target.value)}
                  placeholder="020 xxxx xxxx"
                  className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ຜູ້ຈອງ *' : 'Guest Name *'}
              </label>
              <input
                type="text"
                required
                value={resGuestName}
                onChange={(e) => setResGuestName(e.target.value)}
                placeholder={lang === 'lo' ? 'ປ້ອນຊື່ ແລະ ນາມສະກຸນ' : 'Enter your name'}
                className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ໝາຍເຫດເພີ່ມເຕີມ (ຖ້າມີ)' : 'Special Note (optional)'}
              </label>
              <input
                type="text"
                value={resNote}
                onChange={(e) => setResNote(e.target.value)}
                placeholder={lang === 'lo' ? 'ເຊັ່ນ ຂໍຕັ່ງເດັກນ້ອຍ, ມາຮອດກ່ອນ 10 ນາທີ' : 'e.g. Baby chair needed'}
                className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-xs"
              />
            </div>

            {/* Optional Pre-Order Menu into Reservation Bill */}
            <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#14532D]">
                    {lang === 'lo'
                      ? '🍽️ ສັ່ງອາຫານ-ເຄື່ອງດື່ມລ່ວງໜ້າເຂົ້າບິນຈອງ (ທາງເລືອກ)'
                      : '🍽️ Pre-order Food / Drinks With Reservation (Optional)'}
                  </div>
                  <div className="text-[11px] text-[#526056]">
                    {lang === 'lo'
                      ? 'ສົ່ງບິນເຂົ້າຄົວ/ບາໄວ້ລ່ວງໜ້າ — ລະບົບຈະແຈ້ງເຕືອນໃຫ້ເລີ່ມປຸງແຕ່ງ ~1 ຊມ ກ່ອນເວລາເຂົ້າມາກິນ'
                      : 'Kitchen/Bar gets advance record and ~1 hr prep alert before arrival.'}
                  </div>
                </div>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setResPreOrderItems(cart.map((c) => ({ ...c, lineId: makeId('resline') })))}
                    className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-semibold hover:bg-[#166534] cursor-pointer"
                  >
                    {lang === 'lo' ? `ດຶງຈາກບິນ (${cart.length})` : `Import Cart (${cart.length})`}
                  </button>
                )}
              </div>

              <input
                type="text"
                value={resMenuSearch}
                onChange={(e) => setResMenuSearch(e.target.value)}
                placeholder={lang === 'lo' ? 'ຄົ້ນຫາເມນູເພື່ອຈອງລ່ວງໜ້າ...' : 'Search menu to pre-order...'}
                className="w-full h-8 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
              />

              <div className="max-h-36 overflow-y-auto divide-y divide-[#E5DFD3] bg-white rounded-lg border border-[#E5DFD3]">
                {resMenuCatalog.slice(0, 24).map((prod) => {
                  const qty = resPreOrderItems.find((i) => i.productId === prod.id)?.qty || 0;
                  return (
                    <div key={prod.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1A241E] truncate">
                          {lang === 'lo' ? prod.nameLo : prod.name}
                        </div>
                        <div className="text-[11px] font-mono-num text-[#14532D]">
                          {formatMoney(getBranchPrice(prod), settings.baseCurrency)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {qty > 0 && (
                          <button
                            type="button"
                            onClick={() => adjustResPreOrderQty(prod, -1)}
                            className="w-6 h-6 rounded border border-[#E5DFD3] flex items-center justify-center hover:bg-[#FAF7F2] cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                        )}
                        {qty > 0 && <span className="w-5 text-center font-mono-num font-bold">{qty}</span>}
                        <button
                          type="button"
                          onClick={() => adjustResPreOrderQty(prod, 1)}
                          className="w-6 h-6 rounded bg-[#14532D] text-white flex items-center justify-center hover:bg-[#166534] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {resPreOrderItems.length > 0 && (
                <div className="flex items-center justify-between text-xs font-bold text-[#14532D] pt-1">
                  <span>
                    {lang === 'lo'
                      ? `ເລືອກໄວ້ແລ້ວ ${resPreOrderItems.reduce((s, i) => s + i.qty, 0)} ລາຍການ`
                      : `${resPreOrderItems.reduce((s, i) => s + i.qty, 0)} items selected`}
                  </span>
                  <span className="font-mono-num">
                    {formatMoney(resPreOrderTotal, settings.baseCurrency)}
                  </span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={resSubmitting}
              className="w-full h-11 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {resSubmitting
                ? lang === 'lo'
                  ? 'ກຳລັງສົ່ງຄຳຂໍຈອງ...'
                  : 'Submitting...'
                : lang === 'lo'
                  ? 'ຢືນຢັນຈອງໂຕະລ່ວງໜ້າ'
                  : 'Confirm Table Reservation'}
            </button>
          </form>
        </div>
      )}

      {/* Toast Notification on Customer Webpage */}
      {toast && (
        <div
          className={`fixed bottom-20 right-5 z-[80] px-4 py-2.5 rounded-xl border text-xs font-semibold shadow-lg ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : toast.tone === 'success'
                ? 'bg-[#14532D] border-[#14532D] text-white'
                : 'bg-white border-[#E5DFD3] text-[#1A241E]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
