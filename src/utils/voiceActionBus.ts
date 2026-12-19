import {
  Account,
  AppView,
  BusinessSettings,
  Category,
  DiningTable,
  Ingredient,
  ModifierGroup,
  OnlineOrder,
  Order,
  OrderItem,
  OrderType,
  PaymentMethodType,
  Product,
  StationType,
  TableStatus,
} from '../types/cafe';
import { generateFreeDishImageUrl } from './freeDishImage';
import { isRestrictedSecurityIntent } from './localVoiceParser';
import { openExternalDisplayWindow } from './displayAutoLaunch';
import { publishCustomerDisplayState } from './customerDisplaySync';
import { timestampToMs } from './csvHelper';

export interface PosVoiceController {
  getState: () => {
    billTab: string;
    orderType: OrderType;
    selectedTableId: string;
    editingOrderId?: string;
    cart: OrderItem[];
    netTotal: number;
    payModalOpen: boolean;
  };
  selectTakeawayMode: () => void;
  selectTableForBill: (tableId: string) => void;
  setBillTab: (tab: 'dine_in' | 'takeaway' | 'delivery' | 'online_booking' | 'credit' | 'all') => void;
  setCategoryFilter: (catId: string) => void;
  loadOrderById: (orderId: string) => void;
  pushDirectItems: (items: Array<{ product: Product; qty: number; modifiers?: { groupName: string; optionName: string; priceDelta: number }[]; note?: string }>) => void;
  removeOrAdjustCartItem: (productQuery: string, action: string, qty?: number, note?: string) => boolean;
  sendToKdsNow: () => Promise<string | undefined>;
  holdBillNow: () => Promise<void>;
  openCheckoutModal: (opts?: { initialCredit?: boolean; allowCreditDraft?: boolean }) => void;
  openDailyHistoryModal: () => void;
  openBankQrModal: () => void;
}

export interface AppVoiceBridge {
  activeBranchId: string;
  activeView: AppView;
  settings: BusinessSettings;
  categories: Category[];
  modifierGroups: ModifierGroup[];
  products: Product[];
  tables: DiningTable[];
  orders: Order[];
  onlineOrders: OnlineOrder[];
  accounts: Account[];
  ingredients: Ingredient[];
  hasPermission: (module: any, action?: any) => boolean;
  navigateView: (view: AppView, opts?: { tableId?: string; orderId?: string; kdsStation?: 'all' | StationType }) => void;
  openExternalLauncherModal: (preset?: 'customer_display' | 'kds_all' | 'tables_display') => void;
  savePosOrder: (input: any) => Promise<string>;
  completeOrderPayment: (input: any) => Promise<void>;
  recordCreditRepayment: (input: any) => Promise<void>;
  cancelOrder: (orderId: string, reason?: string) => Promise<void>;
  saveProduct: (input: any) => Promise<string>;
  deleteProduct: (id: string) => Promise<void>;
  saveCategory: (input: any) => Promise<string>;
  deleteCategory: (id: string) => Promise<void>;
  saveTable: (input: any) => Promise<string>;
  deleteTable: (id: string) => Promise<void>;
  updateTableStatus: (id: string, status: TableStatus) => Promise<void>;
}

let appBridgeRef: AppVoiceBridge | null = null;
let posBridgeRef: PosVoiceController | null = null;

export function registerAppVoiceBridge(bridge: AppVoiceBridge | null) {
  appBridgeRef = bridge;
}

export function registerPosVoiceController(controller: PosVoiceController | null) {
  posBridgeRef = controller;
}

function normalizeSearch(s?: string): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function findTableMatch(tables: DiningTable[], branchId: string, queryStr?: string): DiningTable | undefined {
  const q = normalizeSearch(queryStr);
  if (!q) return undefined;
  const branchTables = tables.filter((t) => t.branchId === branchId);
  const numOnly = q.replace(/[^\da-z]/gi, '');

  return (
    branchTables.find((t) => normalizeSearch(t.code) === q || normalizeSearch(t.nameLo) === q || normalizeSearch(t.name) === q) ||
    branchTables.find((t) => {
      const codeNorm = t.code.toLowerCase().replace(/[^\da-z]/gi, '');
      const nameLoNorm = (t.nameLo || '').toLowerCase().replace(/\s+/g, '');
      return (
        codeNorm === numOnly ||
        `t${numOnly}` === codeNorm ||
        nameLoNorm.includes(q.replace(/\s+/g, '')) ||
        q.includes(t.code.toLowerCase())
      );
    })
  );
}

export function findProductMatch(products: Product[], queryStr?: string): Product | undefined {
  const q = normalizeSearch(queryStr);
  if (!q) return undefined;
  const active = products.filter((p) => p.isActive);
  return (
    active.find((p) => normalizeSearch(p.nameLo) === q || normalizeSearch(p.name) === q || normalizeSearch(p.sku) === q) ||
    active.find((p) => normalizeSearch(p.nameLo).includes(q) || normalizeSearch(p.name).includes(q)) ||
    active.find((p) => q.includes(normalizeSearch(p.nameLo)) || (p.name && q.includes(normalizeSearch(p.name))))
  );
}

function resolveModifiersForProduct(
  product: Product,
  allGroups: ModifierGroup[],
  requestedSize?: string,
  requestedMods?: string[]
): { mods: { groupName: string; optionName: string; priceDelta: number }[]; extraNoteParts: string[] } {
  const mods: { groupName: string; optionName: string; priceDelta: number }[] = [];
  const extraNoteParts: string[] = [];
  const wanted = [...(requestedSize ? [requestedSize] : []), ...(requestedMods || [])]
    .map((x) => x.trim())
    .filter(Boolean);

  const candidateGroups =
    product.modifierGroupIds && product.modifierGroupIds.length > 0
      ? allGroups.filter((g) => product.modifierGroupIds!.includes(g.id))
      : allGroups;

  for (const w of wanted) {
    const wl = w.toLowerCase();
    let matched = false;
    for (const grp of candidateGroups) {
      const opt = grp.options.find(
        (o) =>
          o.nameLo.toLowerCase().includes(wl) ||
          o.name.toLowerCase().includes(wl) ||
          wl.includes(o.nameLo.toLowerCase()) ||
          wl.includes(o.name.toLowerCase())
      );
      if (opt) {
        mods.push({
          groupName: grp.nameLo || grp.name,
          optionName: opt.nameLo || opt.name,
          priceDelta: opt.priceDelta || 0,
        });
        matched = true;
        break;
      }
    }
    if (!matched) {
      extraNoteParts.push(w);
    }
  }
  return { mods, extraNoteParts };
}

export function buildLiveVoiceContextSnapshot(assistantName: string, voiceGender: 'female' | 'male') {
  const app = appBridgeRef;
  if (!app) return { assistantName, voiceGender };

  const branchId = app.activeBranchId;
  const branchTables = app.tables.filter((t) => t.branchId === branchId);
  const openOrders = app.orders.filter(
    (o) => o.branchId === branchId && o.status !== 'completed' && o.status !== 'cancelled'
  );
  const creditBills = app.orders.filter(
    (o) =>
      o.branchId === branchId &&
      o.status !== 'cancelled' &&
      (o.isCredit || o.paymentStatus === 'credit' || o.paymentStatus === 'partial') &&
      (o.dueAmount || 0) > 0
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayPaid = app.orders.filter((o) => {
    if (o.branchId !== branchId || o.status !== 'completed' || o.paymentStatus !== 'paid') return false;
    const ms = o.openedAtMs || timestampToMs(o.createdAt);
    return ms > 0 ? new Date(ms).toISOString().slice(0, 10) === todayStr : true;
  });
  const todayRevenue = todayPaid.reduce((s, o) => s + (o.netTotal || 0), 0);

  const posState = posBridgeRef?.getState();
  const activeTbl = posState?.selectedTableId
    ? branchTables.find((t) => t.id === posState.selectedTableId)
    : undefined;

  return {
    assistantName,
    voiceGender,
    businessNameLo: app.settings?.businessNameLo || 'Lody Coffee Shop',
    activeView: app.activeView,
    currentTableLabel: activeTbl
      ? `${activeTbl.code} ${activeTbl.nameLo || activeTbl.name}`
      : posState?.orderType === 'takeaway'
      ? 'ຊື້ກັບບ້ານ'
      : '',
    currentCartTotal: posState?.netTotal || 0,
    categories: app.categories.filter((c) => c.isActive).map((c) => ({ nameLo: c.nameLo, name: c.name })),
    menuSummary: app.products
      .filter((p) => p.isActive)
      .slice(0, 90)
      .map((p) => {
        const cat = app.categories.find((c) => c.id === p.categoryId);
        const modLabels = (p.modifierGroupIds || [])
          .map((gid) => app.modifierGroups.find((g) => g.id === gid))
          .filter(Boolean)
          .flatMap((g) => g!.options.map((o) => o.nameLo || o.name))
          .slice(0, 6);
        return {
          nameLo: p.nameLo,
          name: p.name,
          price: p.price,
          categoryLo: cat?.nameLo || '',
          station: p.station,
          modifiers: modLabels,
        };
      }),
    tablesSummary: branchTables.map((t) => {
      const ord =
        openOrders.find((o) => o.id === t.currentOrderId || o.tableId === t.id) || undefined;
      return {
        code: t.code,
        nameLo: t.nameLo || t.name,
        status: t.status,
        billTotal: ord?.netTotal || 0,
        itemsShort: ord
          ? ord.items.map((i) => `${i.nameLo || i.name}x${i.qty}`).join(', ')
          : '',
      };
    }),
    takeawayOpen: openOrders
      .filter((o) => o.orderType === 'takeaway')
      .slice(0, 10)
      .map((o) => ({
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        netTotal: o.netTotal,
        itemsShort: o.items.map((i) => `${i.nameLo || i.name}x${i.qty}`).join(', '),
      })),
    creditBills: creditBills.slice(0, 15).map((c) => ({
      orderNumber: c.orderNumber,
      customerName: c.customerName || c.memberName || 'ລູກຄ້າ',
      customerPhone: c.customerPhone,
      dueAmount: c.dueAmount,
    })),
    todayStats: {
      revenue: todayRevenue,
      paidCount: todayPaid.length,
      openCount: openOrders.length,
      creditTotal: creditBills.reduce((s, c) => s + (c.dueAmount || 0), 0),
      pendingOnline: app.onlineOrders.filter(
        (o) => o.branchId === branchId && o.status === 'received'
      ).length,
      lowStock: app.ingredients.filter((i) => i.kitchenStatus !== 'ok').length,
    },
  };
}

export interface ToolExecutionResult {
  ok: boolean;
  blocked?: boolean;
  enterSleep?: boolean;
  messageLo: string;
  data?: Record<string, unknown>;
}

const BLOCKED_NAVIGATION_TARGETS = new Set([
  'settings',
  'audit',
  'backup',
  'pin',
  'secrets',
  'admin_code',
]);

export async function executeVoiceToolCall(
  name: string,
  args: Record<string, unknown> = {}
): Promise<ToolExecutionResult> {
  const app = appBridgeRef;
  if (!app) {
    return { ok: false, messageLo: 'ລະບົບໜ້າຫຼັກຍັງບໍ່ພ້ອມ ກະລຸນາລອງໃໝ່' };
  }

  // Hard security guardrail
  const rawJoined = JSON.stringify(args);
  if (
    BLOCKED_NAVIGATION_TARGETS.has(String(args.target || '').toLowerCase()) ||
    isRestrictedSecurityIntent(rawJoined)
  ) {
    return {
      ok: false,
      blocked: true,
      messageLo:
        'ຂໍອະໄພ ລະບົບສຽງບໍ່ໄດ້ຮັບອະນຸຍາດໃຫ້ເຂົ້າເຖິງການຕັ້ງຄ່າລະບົບ ຫຼື ຂໍ້ມູນຄວາມປອດໄພ ກະລຸນາກົດຈັດການເອງດ້ວຍມືເດີ້.',
    };
  }

  try {
    if (name === 'enterSleepMode') {
      return {
        ok: true,
        enterSleep: true,
        messageLo: 'ໂດຍ ເຂົ້າສູ່ໂໝດພັກຜ່ອນແລ້ວ',
      };
    }

    if (name === 'getShopAnalytics') {
      const snap = buildLiveVoiceContextSnapshot('ເຄົາເຕີ້', 'female') as any;
      const scope = String(args.scope || 'today_summary');
      if (scope === 'credit_list') {
        const list = snap.creditBills || [];
        if (list.length === 0) return { ok: true, messageLo: 'ຕອນນີ້ບໍ່ມີບິນຕິດໜີ້ຄ້າງຊຳລະເລີຍ' };
        const detail = list
          .slice(0, 5)
          .map((c: any) => `${c.customerName} ຄ້າງ ${Number(c.dueAmount).toLocaleString()} ກີບ`)
          .join(', ');
        return {
          ok: true,
          messageLo: `ມີບິນຕິດໜີ້ ${list.length} ບິນ ຍອດລວມ ${Number(snap.todayStats.creditTotal).toLocaleString()} ກີບ: ${detail}`,
          data: { creditBills: list },
        };
      }
      return {
        ok: true,
        messageLo: `ມື້ນີ້ຂາຍໄດ້ ${Number(snap.todayStats.revenue).toLocaleString()} ກີບ ຈາກ ${snap.todayStats.paidCount} ບິນ ຕອນນີ້ມີບິນກຳລັງເປີດຢູ່ ${snap.todayStats.openCount} ບິນ ແລະ ບິນຕິດໜີ້ລວມ ${Number(snap.todayStats.creditTotal).toLocaleString()} ກີບ.`,
        data: snap.todayStats,
      };
    }

    if (name === 'controlUiScreen') {
      const target = String(args.target || '');
      if (BLOCKED_NAVIGATION_TARGETS.has(target.toLowerCase())) {
        return {
          ok: false,
          blocked: true,
          messageLo: 'ຂໍອະໄພ ບໍ່ອະນຸຍາດໃຫ້ເປີດໜ້າຕັ້ງຄ່າລະບົບຜ່ານສຽງເດີ້.',
        };
      }

      if (target === 'customer_display' || target === 'kds_screen' || target === 'tables_display') {
        const preset =
          target === 'kds_screen'
            ? 'kds_all'
            : target === 'tables_display'
            ? 'tables_display'
            : 'customer_display';
        if (args.openInNewWindow) {
          const url = `${window.location.origin}/?view=${preset === 'kds_all' ? 'kds&kiosk=1&station=all' : preset}&branch=${encodeURIComponent(app.activeBranchId)}`;
          await openExternalDisplayWindow({ url, windowName: `lody_screen_${preset}` });
        } else {
          app.openExternalLauncherModal(preset);
        }
        return { ok: true, messageLo: 'ເປີດໜ້າຈໍແຍກໃຫ້ແລ້ວເດີ້' };
      }

      if (target === 'daily_bills_history') {
        app.navigateView('pos');
        setTimeout(() => posBridgeRef?.openDailyHistoryModal(), 120);
        return { ok: true, messageLo: 'ເປີດໜ້າສະຫຼຸບບິນລວມໃຫ້ແລ້ວ' };
      }

      if (target === 'bank_qr') {
        app.navigateView('pos');
        setTimeout(() => posBridgeRef?.openBankQrModal(), 120);
        return { ok: true, messageLo: 'ເປີດໜ້າຈໍ QR ຮັບໂອນເງິນໃຫ້ແລ້ວ' };
      }

      const validViews: AppView[] = [
        'home',
        'pos',
        'kds',
        'tables',
        'online_orders',
        'recipes',
        'members',
        'menu',
        'promotions',
        'inventory',
        'dashboard',
        'finance',
        'employees',
        'storefront',
      ];
      if (!validViews.includes(target as AppView)) {
        return { ok: false, messageLo: 'ບໍ່ພົບໜ້າທີ່ຕ້ອງການເປີດ' };
      }

      const matchedTbl = args.tableQuery
        ? findTableMatch(app.tables, app.activeBranchId, String(args.tableQuery))
        : undefined;
      app.navigateView(target as AppView, {
        tableId: matchedTbl?.id,
        kdsStation: (args.kdsStation as any) || undefined,
      });

      if (target === 'pos') {
        setTimeout(() => {
          if (args.posTab) {
            posBridgeRef?.setBillTab(String(args.posTab) as any);
          }
          if (matchedTbl) {
            posBridgeRef?.selectTableForBill(matchedTbl.id);
          }
          if (args.categoryQuery) {
            const q = normalizeSearch(String(args.categoryQuery));
            const cat = app.categories.find(
              (c) => normalizeSearch(c.nameLo).includes(q) || normalizeSearch(c.name).includes(q)
            );
            if (cat) posBridgeRef?.setCategoryFilter(cat.id);
          }
        }, 120);
      }
      return { ok: true, messageLo: 'ເປີດໜ້າທີ່ຕ້ອງການໃຫ້ແລ້ວເດີ້' };
    }

    if (name === 'orderItems') {
      const orderSpecs = Array.isArray(args.orders) ? (args.orders as any[]) : [];
      if (orderSpecs.length === 0) {
        return { ok: false, messageLo: 'ບໍ່ພົບລາຍການທີ່ຕ້ອງການສັ່ງ' };
      }

      const summaries: string[] = [];
      const missingItems: string[] = [];
      let lastLoadedOrderId: string | undefined;
      let lastTableId: string | undefined;

      for (const spec of orderSpecs) {
        const orderType: OrderType =
          spec.orderType === 'takeaway' || spec.orderType === 'delivery'
            ? spec.orderType
            : spec.tableQuery
            ? 'dine_in'
            : 'takeaway';

        const matchedTable =
          orderType === 'dine_in'
            ? findTableMatch(app.tables, app.activeBranchId, spec.tableQuery)
            : undefined;

        if (orderType === 'dine_in' && spec.tableQuery && !matchedTable) {
          return {
            ok: false,
            messageLo: `ບໍ່ພົບ "${spec.tableQuery}" ໃນສາຂານີ້ ຕ້ອງການໃຫ້ເພີ່ມໂຕະໃໝ່ ຫຼື ເລືອກໂຕະໃດແທນ?`,
          };
        }

        const specItems = Array.isArray(spec.items) ? spec.items : [];
        const resolvedItems: Array<{
          product: Product;
          qty: number;
          mods: { groupName: string; optionName: string; priceDelta: number }[];
          note: string;
        }> = [];

        for (const it of specItems) {
          const prod = findProductMatch(app.products, it.productQuery);
          if (!prod) {
            missingItems.push(String(it.productQuery || ''));
            continue;
          }
          const qty = Math.max(1, Math.round(Number(it.qty) || 1));
          const { mods, extraNoteParts } = resolveModifiersForProduct(
            prod,
            app.modifierGroups,
            it.size,
            it.modifiers
          );
          const note = [
            mods.map((m) => m.optionName).join(' · '),
            [...extraNoteParts, it.note].filter(Boolean).join(', '),
          ]
            .filter(Boolean)
            .join(' | ');
          resolvedItems.push({ product: prod, qty, mods, note });
        }

        if (missingItems.length > 0 && resolvedItems.length === 0) {
          return {
            ok: false,
            messageLo: `ບໍ່ມີເມນູ "${missingItems.join(', ')}" ໃນຮ້ານເທື່ອ ຕ້ອງການໃຫ້ຂ້ອຍເພີ່ມເປັນເມນູໃໝ່ເລີຍບໍ? ລາຄາຈັກກີບດີ?`,
          };
        }

        // Locate existing open order for this table (or active takeaway if single order)
        const existingOpenOrder =
          orderType === 'dine_in' && matchedTable
            ? app.orders.find(
                (o) =>
                  o.branchId === app.activeBranchId &&
                  o.status !== 'completed' &&
                  o.status !== 'cancelled' &&
                  (o.id === matchedTable.currentOrderId || o.tableId === matchedTable.id)
              )
            : undefined;

        const baseItems: OrderItem[] = existingOpenOrder
          ? existingOpenOrder.items.map((x) => ({ ...x }))
          : [];

        for (const r of resolvedItems) {
          const extraDelta = r.mods.reduce((s, m) => s + m.priceDelta, 0);
          const unitPrice = r.product.price + extraDelta;
          const idx = baseItems.findIndex(
            (x) => x.productId === r.product.id && (x.note || '') === r.note
          );
          if (idx >= 0) {
            baseItems[idx].qty += r.qty;
            baseItems[idx].lineTotal = baseItems[idx].qty * baseItems[idx].unitPrice;
          } else {
            baseItems.push({
              lineId: `${r.product.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              productId: r.product.id,
              name: r.product.name,
              nameLo: r.product.nameLo,
              station: r.product.station,
              qty: r.qty,
              unitPrice,
              unitCost: r.product.cost || 0,
              modifiers: r.mods,
              ...(r.note ? { note: r.note } : {}),
              lineTotal: unitPrice * r.qty,
              sentToKds: false,
              sentQty: 0,
            });
          }
        }

        const shouldSendKds = spec.sendToKds !== false;
        const savedId = await app.savePosOrder({
          existingOrderId: existingOpenOrder?.id,
          branchId: app.activeBranchId,
          orderType,
          tableId: orderType === 'dine_in' ? matchedTable?.id : undefined,
          tableName:
            orderType === 'dine_in' && matchedTable
              ? `${matchedTable.code} · ${matchedTable.nameLo || matchedTable.name}`
              : undefined,
          guestCount: existingOpenOrder?.guestCount || 1,
          items: baseItems,
          discountAmount: existingOpenOrder?.discountAmount || 0,
          sendToKitchen: shouldSendKds,
        });

        lastLoadedOrderId = savedId;
        lastTableId = matchedTable?.id;

        const targetDesc =
          orderType === 'takeaway'
            ? 'ຊື້ກັບບ້ານ'
            : matchedTable
            ? matchedTable.nameLo || matchedTable.code
            : 'ໜ້າຮ້ານ';
        const itemsDesc = resolvedItems.map((r) => `${r.product.nameLo} ${r.qty}`).join(', ');
        summaries.push(`${targetDesc}: ${itemsDesc}`);
      }

      // Sync UI view so staff sees the latest bill right away
      if (lastLoadedOrderId) {
        if (app.activeView !== 'pos') {
          app.navigateView('pos', { orderId: lastLoadedOrderId, tableId: lastTableId });
        } else if (posBridgeRef) {
          setTimeout(() => {
            if (lastTableId) posBridgeRef?.selectTableForBill(lastTableId);
            else if (lastLoadedOrderId) posBridgeRef?.loadOrderById(lastLoadedOrderId);
          }, 120);
        }
      }

      const missingWarning =
        missingItems.length > 0
          ? ` (ໝາຍເຫດ: ຍັງບໍ່ພົບເມນູ ${missingItems.join(', ')} ບອກລາຄາເພື່ອໃຫ້ສ້າງເພີ່ມໄດ້ເດີ້)`
          : '';
      return {
        ok: true,
        messageLo: `ສັ່ງ ${summaries.join(' ແລະ ')} ສົ່ງເຂົ້າຄົວແລ້ວ!${missingWarning}`,
      };
    }

    if (name === 'removeOrEditBillItem') {
      const targetOrder = findOpenOrderByQuery(app, String(args.tableQuery || 'current'));
      if (!targetOrder) {
        // Fallback to unsaved POS cart if open
        if (posBridgeRef) {
          const ok = posBridgeRef.removeOrAdjustCartItem(
            String(args.productQuery || ''),
            String(args.action || 'remove'),
            args.qty ? Number(args.qty) : undefined,
            args.note ? String(args.note) : undefined
          );
          if (ok) return { ok: true, messageLo: `ປັບປຸງລາຍການ "${args.productQuery}" ໃນບິນໃຫ້ແລ້ວ` };
        }
        return { ok: false, messageLo: 'ບໍ່ພົບບິນທີ່ຕ້ອງການແກ້ໄຂລາຍການ' };
      }

      const q = normalizeSearch(String(args.productQuery || ''));
      const act = String(args.action || 'remove');
      const nextItems = [...targetOrder.items];
      const idx = nextItems.findIndex(
        (i) => normalizeSearch(i.nameLo).includes(q) || normalizeSearch(i.name).includes(q)
      );
      if (idx < 0) {
        return { ok: false, messageLo: `ບໍ່ພົບ "${args.productQuery}" ໃນບິນນີ້` };
      }
      if (act === 'remove') {
        nextItems.splice(idx, 1);
      } else if (act === 'decrease_qty') {
        const nextQty = nextItems[idx].qty - Math.max(1, Number(args.qty) || 1);
        if (nextQty <= 0) nextItems.splice(idx, 1);
        else {
          nextItems[idx].qty = nextQty;
          nextItems[idx].lineTotal = nextQty * nextItems[idx].unitPrice;
        }
      } else if (act === 'set_qty') {
        const nextQty = Math.max(1, Number(args.qty) || 1);
        nextItems[idx].qty = nextQty;
        nextItems[idx].lineTotal = nextQty * nextItems[idx].unitPrice;
      } else if (act === 'update_note') {
        nextItems[idx].note = String(args.note || '');
      }

      if (nextItems.length === 0) {
        await app.cancelOrder(targetOrder.id, 'Removed all items via voice');
        return { ok: true, messageLo: `ລົບລາຍການ ແລະ ຍົກເລີກບິນ ${targetOrder.tableName || targetOrder.orderNumber} ແລ້ວ` };
      }

      await app.savePosOrder({
        existingOrderId: targetOrder.id,
        branchId: targetOrder.branchId,
        orderType: targetOrder.orderType,
        tableId: targetOrder.tableId,
        tableName: targetOrder.tableName,
        guestCount: targetOrder.guestCount || 1,
        items: nextItems,
        discountAmount: targetOrder.discountAmount || 0,
        sendToKitchen: false,
      });
      if (posBridgeRef) posBridgeRef.loadOrderById(targetOrder.id);
      return { ok: true, messageLo: `ອັບເດດ "${args.productQuery}" ໃນບິນແລ້ວເດີ້` };
    }

    if (name === 'getBillSummary') {
      const targetOrder = findOpenOrderByQuery(app, String(args.tableQuery || 'current'));
      if (!targetOrder) {
        const posCart = posBridgeRef?.getState();
        if (posCart && posCart.cart.length > 0) {
          const itemTxt = posCart.cart.map((i) => `${i.nameLo} ${i.qty} ລາຄາ ${i.lineTotal.toLocaleString()}`).join(', ');
          return {
            ok: true,
            messageLo: `ບິນປັດຈຸບັນມີ ${itemTxt} — ລວມທັງໝົດ ${posCart.netTotal.toLocaleString()} ກີບ`,
          };
        }
        return { ok: false, messageLo: `ຍັງບໍ່ມີບິນຄ້າງສຳລັບ "${args.tableQuery || 'ໂຕະນີ້'}" ເທື່ອ` };
      }

      if (args.showOnCustomerDisplay !== false) {
        publishCustomerDisplayState({
          branchId: app.activeBranchId,
          stage: 'paying',
          orderNumber: targetOrder.orderNumber,
          orderType: targetOrder.orderType,
          tableLabel: targetOrder.tableName,
          guestCount: targetOrder.guestCount,
          items: targetOrder.items,
          currency: targetOrder.currency,
          displayCurrency: targetOrder.currency,
          subtotal: targetOrder.subtotal,
          manualDiscount: targetOrder.discountAmount || 0,
          memberDiscount: targetOrder.memberDiscountAmount || 0,
          promoDiscount: targetOrder.promoDiscountAmount || 0,
          pointsDiscount: targetOrder.pointsDiscountAmount || 0,
          serviceAmt: targetOrder.serviceChargeAmount || 0,
          taxAmt: targetOrder.taxAmount || 0,
          netTotal: targetOrder.netTotal,
          combinedNetDueBase: targetOrder.dueAmount ?? targetOrder.netTotal,
          updatedAtMs: Date.now(),
        });
      }
      if (posBridgeRef) posBridgeRef.loadOrderById(targetOrder.id);

      const list = targetOrder.items
        .map((i) => `${i.nameLo || i.name} ${i.qty} (${i.lineTotal.toLocaleString()})`)
        .join(', ');
      return {
        ok: true,
        messageLo: `${targetOrder.tableName || 'ຊື້ກັບບ້ານ'} ມີ ${list} — ລວມທັງໝົດ ${targetOrder.netTotal.toLocaleString()} ກີບ. ເກັບເງິນເລີຍບໍ?`,
        data: { orderId: targetOrder.id, netTotal: targetOrder.netTotal },
      };
    }

    if (name === 'checkoutBill') {
      const action = String(args.action || 'open_modal');
      const targetOrder = findOpenOrderByQuery(app, String(args.tableQuery || 'current'));

      if (!targetOrder) {
        return { ok: false, messageLo: 'ຍັງບໍ່ພົບບິນທີ່ຈະຊຳລະ ຫຼື ພັກບິນ' };
      }

      app.navigateView('pos', { orderId: targetOrder.id, tableId: targetOrder.tableId });
      setTimeout(() => posBridgeRef?.loadOrderById(targetOrder.id), 100);

      if (action === 'cancel_bill') {
        await app.cancelOrder(targetOrder.id, String(args.reason || 'Voice cancelled'));
        return {
          ok: true,
          messageLo: `ຍົກເລີກບິນ ${targetOrder.tableName || targetOrder.orderNumber} ແລ້ວ`,
        };
      }

      if (action === 'hold_bill') {
        await app.savePosOrder({
          existingOrderId: targetOrder.id,
          branchId: targetOrder.branchId,
          orderType: targetOrder.orderType,
          tableId: targetOrder.tableId,
          tableName: targetOrder.tableName,
          guestCount: targetOrder.guestCount || 1,
          items: targetOrder.items,
          discountAmount: targetOrder.discountAmount || 0,
          isHeld: true,
          sendToKitchen: false,
        });
        return {
          ok: true,
          messageLo: `ພັກບິນ ${targetOrder.tableName || targetOrder.orderNumber} ໄວ້ໃຫ້ແລ້ວ`,
        };
      }

      if (action === 'open_modal') {
        setTimeout(() => posBridgeRef?.openCheckoutModal({ initialCredit: false }), 150);
        return {
          ok: true,
          messageLo: `ເປີດໜ້າຊຳລະເງິນໃຫ້ ${targetOrder.tableName || targetOrder.orderNumber} ຍອດ ${targetOrder.netTotal.toLocaleString()} ກີບ. ຮັບເງິນສົດຄົບແລ້ວ ຫຼື ໂອນແລ້ວບໍ?`,
        };
      }

      if (action === 'record_credit') {
        const custName = String(args.customerName || targetOrder.customerName || '').trim();
        if (!custName) {
          setTimeout(() => posBridgeRef?.openCheckoutModal({ initialCredit: true, allowCreditDraft: true }), 150);
          return {
            ok: false,
            messageLo: 'ຈະບັນທຶກຕິດໜີ້ໃນຊື່ລູກຄ້າທ່ານໃດ? ຂໍຊື່ລູກຄ້າແນ່ເດີ້.',
          };
        }
        const deposit = Math.max(0, Number(args.creditDeposit) || 0);
        const method: PaymentMethodType =
          args.paymentMethod === 'qr' || args.paymentMethod === 'bank_transfer'
            ? args.paymentMethod
            : 'cash';
        const acc =
          app.accounts.find(
            (a) =>
              a.branchId === app.activeBranchId &&
              (method === 'cash' ? a.type === 'cash_drawer' : a.type === method)
          ) || app.accounts.find((a) => a.branchId === app.activeBranchId);

        await app.completeOrderPayment({
          orderId: targetOrder.id,
          accountId: acc?.id || '',
          method,
          currency: 'LAK',
          amountPaid: deposit,
          customerName: custName,
          customerPhone: args.customerPhone ? String(args.customerPhone) : undefined,
          isCredit: true,
          creditDueDate: args.creditDueDate ? String(args.creditDueDate) : undefined,
          creditNote: args.creditNote ? String(args.creditNote) : 'ຕິດໜີ້ຜ່ານສຽງ',
        });
        return {
          ok: true,
          messageLo: `ບັນທຶກບິນຕິດໜີ້ຊື່ ${custName} ຍອດ ${(targetOrder.netTotal - deposit).toLocaleString()} ກີບ ແລ້ວ.`,
        };
      }

      if (action === 'complete_payment') {
        if (args.confirmedReceived !== true) {
          setTimeout(() => posBridgeRef?.openCheckoutModal({ initialCredit: false }), 150);
          return {
            ok: false,
            messageLo: `ຍອດຊຳລະແມ່ນ ${targetOrder.netTotal.toLocaleString()} ກີບ — ຮັບເງິນສົດຄົບ ຫຼື ກວດຍອດໂອນແລ້ວບໍ?`,
          };
        }
        const method: PaymentMethodType =
          args.paymentMethod === 'qr' || args.paymentMethod === 'bank_transfer'
            ? args.paymentMethod
            : 'cash';
        const acc =
          app.accounts.find(
            (a) =>
              a.branchId === app.activeBranchId &&
              (method === 'cash' ? a.type === 'cash_drawer' : a.type === method)
          ) || app.accounts.find((a) => a.branchId === app.activeBranchId);

        if (!acc) {
          return { ok: false, messageLo: 'ຍັງບໍ່ມີບັນຊີຮັບເງິນໃນສາຂານີ້ ກະລຸນາສ້າງບັນຊີໃນໜ້າການເງິນກ່ອນ' };
        }

        const due = Math.max(0, (targetOrder.dueAmount ?? targetOrder.netTotal) - (Number(args.discountAmount) || 0));
        const tendered =
          method === 'cash'
            ? Math.max(due, Number(args.cashTendered) || due)
            : undefined;
        const change = tendered ? Math.max(0, tendered - due) : 0;

        await app.completeOrderPayment({
          orderId: targetOrder.id,
          accountId: acc.id,
          method,
          currency: (args.currency as any) || app.settings.baseCurrency || 'LAK',
          amountPaid: due,
          cashTendered: tendered,
        });

        return {
          ok: true,
          messageLo:
            change > 0
              ? `ປິດບິນຮັບເງິນ ${due.toLocaleString()} ກີບ ແລ້ວ! ເງິນທອນ ${change.toLocaleString()} ກີບ`
              : `ປິດບິນຮັບເງິນ ${due.toLocaleString()} ກີບ ສຳເລັດແລ້ວ!`,
        };
      }
    }

    if (name === 'repayCreditBill') {
      const q = normalizeSearch(String(args.customerOrOrderQuery || ''));
      const creditOrders = app.orders.filter(
        (o) =>
          o.branchId === app.activeBranchId &&
          o.status !== 'cancelled' &&
          (o.isCredit || o.paymentStatus === 'credit' || o.paymentStatus === 'partial') &&
          (o.dueAmount || 0) > 0
      );
      const match = creditOrders.find(
        (o) =>
          normalizeSearch(o.customerName).includes(q) ||
          normalizeSearch(o.memberName).includes(q) ||
          normalizeSearch(o.customerPhone).includes(q) ||
          normalizeSearch(o.orderNumber).includes(q)
      );
      if (!match) {
        return { ok: false, messageLo: `ບໍ່ພົບບິນຕິດໜີ້ຂອງ "${args.customerOrOrderQuery}"` };
      }
      const method: PaymentMethodType =
        args.paymentMethod === 'qr' || args.paymentMethod === 'bank_transfer'
          ? args.paymentMethod
          : 'cash';
      const acc =
        app.accounts.find(
          (a) =>
            a.branchId === app.activeBranchId &&
            (method === 'cash' ? a.type === 'cash_drawer' : a.type === method)
        ) || app.accounts.find((a) => a.branchId === app.activeBranchId);
      if (!acc) return { ok: false, messageLo: 'ຍັງບໍ່ມີບັນຊີຮັບເງິນ' };

      const amt = Math.min(
        match.dueAmount || 0,
        Number(args.amountPaid) > 0 ? Number(args.amountPaid) : match.dueAmount || 0
      );
      await app.recordCreditRepayment({
        orderId: match.id,
        accountId: acc.id,
        method,
        currency: 'LAK',
        amountPaid: amt,
        note: args.note ? String(args.note) : 'ເກັບໜີ້ຜ່ານສຽງ',
      });
      const rem = Math.max(0, (match.dueAmount || 0) - amt);
      return {
        ok: true,
        messageLo:
          rem <= 0
            ? `ເກັບໜີ້ ${match.customerName || match.orderNumber} ຄົບ ${amt.toLocaleString()} ກີບ ແລ້ວ!`
            : `ຮັບຊຳລະໜີ້ ${amt.toLocaleString()} ກີບ ແລ້ວ (ຍັງຄ້າງ ${rem.toLocaleString()} ກີບ)`,
      };
    }

    if (name === 'manageMenuProduct') {
      const action = String(args.action || 'create');
      if (action === 'delete') {
        const prod = findProductMatch(app.products, String(args.productQuery || args.nameLo || ''));
        if (!prod) return { ok: false, messageLo: 'ບໍ່ພົບເມນູທີ່ຕ້ອງການລົບ' };
        await app.deleteProduct(prod.id);
        return { ok: true, messageLo: `ລົບເມນູ "${prod.nameLo}" ແລ້ວ` };
      }

      if (action === 'update') {
        const prod = findProductMatch(app.products, String(args.productQuery || args.nameLo || ''));
        if (!prod) return { ok: false, messageLo: 'ບໍ່ພົບເມນູທີ່ຕ້ອງການແກ້ໄຂ' };
        const matchedCat = args.categoryQuery
          ? app.categories.find((c) =>
              normalizeSearch(c.nameLo).includes(normalizeSearch(String(args.categoryQuery)))
            )
          : undefined;
        await app.saveProduct({
          ...prod,
          nameLo: args.nameLo ? String(args.nameLo) : prod.nameLo,
          name: args.nameEn ? String(args.nameEn) : prod.name,
          price: args.price !== undefined ? Number(args.price) : prod.price,
          cost: args.cost !== undefined ? Number(args.cost) : prod.cost,
          categoryId: matchedCat?.id || prod.categoryId,
          station: (args.station as StationType) || prod.station,
          isActive: args.isActive !== undefined ? Boolean(args.isActive) : prod.isActive,
          showOnline: args.showOnline !== undefined ? Boolean(args.showOnline) : prod.showOnline,
        });
        return { ok: true, messageLo: `ອັບເດດເມນູ "${args.nameLo || prod.nameLo}" ແລ້ວ!` };
      }

      // Create new menu product with free generated dish photo
      const nameLo = String(args.nameLo || args.productQuery || '').trim();
      const nameEn = String(args.nameEn || nameLo).trim();
      const price = Math.max(0, Number(args.price) || 0);
      if (!nameLo || price <= 0) {
        return {
          ok: false,
          messageLo: 'ຈະໃຫ້ຕັ້ງຊື່ເມນູໃໝ່ວ່າແນວໃດ ແລະ ລາຄາຂາຍຈັກກີບ?',
        };
      }
      const station: StationType =
        args.station === 'bar' || args.station === 'dessert' || args.station === 'kitchen'
          ? args.station
          : guessStationFromName(nameLo, nameEn);
      const matchedCat = args.categoryQuery
        ? app.categories.find(
            (c) =>
              normalizeSearch(c.nameLo).includes(normalizeSearch(String(args.categoryQuery))) ||
              normalizeSearch(c.name).includes(normalizeSearch(String(args.categoryQuery)))
          )
        : app.categories.find((c) => c.isActive);
      const categoryId = matchedCat?.id || app.categories[0]?.id || 'cat_food';
      const sku = `MN-${String(app.products.length + 1).padStart(3, '0')}`;
      const imageUrl = generateFreeDishImageUrl(nameLo, nameEn, station, price);

      await app.saveProduct({
        sku,
        name: nameEn,
        nameLo,
        categoryId,
        station,
        price,
        cost: Number(args.cost) || Math.round(price * 0.4),
        prepMinutes: station === 'bar' ? 4 : 8,
        imageUrl,
        showOnline: true,
        isActive: true,
      });

      return {
        ok: true,
        messageLo: `ສ້າງເມນູໃໝ່ "${nameLo}" ລາຄາ ${price.toLocaleString()} ກີບ ພ້ອມຮູບພາບໃຫ້ແລ້ວ!`,
      };
    }

    if (name === 'manageCategory') {
      const action = String(args.action || 'create');
      if (action === 'delete') {
        const q = normalizeSearch(String(args.categoryQuery || args.nameLo || ''));
        const cat = app.categories.find(
          (c) => normalizeSearch(c.nameLo).includes(q) || normalizeSearch(c.name).includes(q)
        );
        if (!cat) return { ok: false, messageLo: 'ບໍ່ພົບໝວດໝູ່ທີ່ຕ້ອງການລົບ' };
        await app.deleteCategory(cat.id);
        return { ok: true, messageLo: `ລົບໝວດໝູ່ "${cat.nameLo}" ແລ້ວ` };
      }
      if (action === 'update') {
        const q = normalizeSearch(String(args.categoryQuery || ''));
        const cat = app.categories.find(
          (c) => normalizeSearch(c.nameLo).includes(q) || normalizeSearch(c.name).includes(q)
        );
        if (!cat) return { ok: false, messageLo: 'ບໍ່ພົບໝວດໝູ່ທີ່ຕ້ອງການແກ້ໄຂ' };
        await app.saveCategory({
          ...cat,
          nameLo: args.nameLo ? String(args.nameLo) : cat.nameLo,
          name: args.nameEn ? String(args.nameEn) : cat.name,
          isActive: args.isActive !== undefined ? Boolean(args.isActive) : cat.isActive,
        });
        return { ok: true, messageLo: `ອັບເດດໝວດໝູ່ "${args.nameLo || cat.nameLo}" ແລ້ວ` };
      }
      const nameLo = String(args.nameLo || args.categoryQuery || '').trim();
      if (!nameLo) return { ok: false, messageLo: 'ກະລຸນາບອກຊື່ໝວດໝູ່ໃໝ່ທີ່ຕ້ອງການເພີ່ມ' };
      await app.saveCategory({
        name: String(args.nameEn || nameLo),
        nameLo,
        sortOrder: app.categories.length + 1,
        isActive: true,
      });
      return { ok: true, messageLo: `ເພີ່ມໝວດໝູ່ "${nameLo}" ແລ້ວ` };
    }

    if (name === 'manageTable') {
      const action = String(args.action || 'create');
      if (action === 'delete') {
        const tbl = findTableMatch(app.tables, app.activeBranchId, String(args.tableQuery || args.code || ''));
        if (!tbl) return { ok: false, messageLo: 'ບໍ່ພົບໂຕະທີ່ຕ້ອງການລົບ' };
        await app.deleteTable(tbl.id);
        return { ok: true, messageLo: `ລົບ ${tbl.nameLo || tbl.code} ແລ້ວ` };
      }
      if (action === 'set_status') {
        const tbl = findTableMatch(app.tables, app.activeBranchId, String(args.tableQuery || args.code || ''));
        if (!tbl) return { ok: false, messageLo: 'ບໍ່ພົບໂຕະ' };
        const st = (args.status as TableStatus) || 'available';
        await app.updateTableStatus(tbl.id, st);
        return { ok: true, messageLo: `ປ່ຽນສະຖານະ ${tbl.nameLo || tbl.code} ເປັນ ${st} ແລ້ວ` };
      }
      if (action === 'update') {
        const tbl = findTableMatch(app.tables, app.activeBranchId, String(args.tableQuery || args.code || ''));
        if (!tbl) return { ok: false, messageLo: 'ບໍ່ພົບໂຕະທີ່ຕ້ອງການແກ້ໄຂ' };
        await app.saveTable({
          ...tbl,
          code: args.code ? String(args.code) : tbl.code,
          nameLo: args.nameLo ? String(args.nameLo) : tbl.nameLo,
          name: args.nameEn ? String(args.nameEn) : tbl.name,
          zoneLo: args.zoneLo ? String(args.zoneLo) : tbl.zoneLo,
          seats: args.seats ? Number(args.seats) : tbl.seats,
        });
        return { ok: true, messageLo: `ອັບເດດຂໍ້ມູນ ${args.nameLo || tbl.nameLo || tbl.code} ແລ້ວ` };
      }
      const branchCount = app.tables.filter((t) => t.branchId === app.activeBranchId).length;
      const code = String(args.code || `T${branchCount + 1}`).trim().toUpperCase();
      const nameLo = String(args.nameLo || `ໂຕະ ${branchCount + 1}`).trim();
      await app.saveTable({
        branchId: app.activeBranchId,
        code,
        name: String(args.nameEn || `Table ${branchCount + 1}`),
        nameLo,
        zone: 'Indoor',
        zoneLo: String(args.zoneLo || 'ໃນຮ້ານ'),
        seats: Math.max(1, Number(args.seats) || 4),
      });
      return { ok: true, messageLo: `ເພີ່ມ "${nameLo}" (${code}) ໃຫ້ແລ້ວ!` };
    }

    return { ok: false, messageLo: `ຍັງບໍ່ຮອງຮັບຄຳສັ່ງ ${name}` };
  } catch (err) {
    return {
      ok: false,
      messageLo: err instanceof Error ? err.message : 'ເກີດຂໍ້ຜິດພາດລະຫວ່າງດຳເນີນການ',
    };
  }
}

function findOpenOrderByQuery(app: AppVoiceBridge, queryStr: string): Order | undefined {
  const q = normalizeSearch(queryStr);
  const openOrders = app.orders.filter(
    (o) => o.branchId === app.activeBranchId && o.status !== 'completed' && o.status !== 'cancelled'
  );

  if (!q || q === 'current') {
    const pos = posBridgeRef?.getState();
    if (pos?.editingOrderId) {
      const found = openOrders.find((o) => o.id === pos.editingOrderId);
      if (found) return found;
    }
    if (pos?.selectedTableId) {
      const found = openOrders.find((o) => o.tableId === pos.selectedTableId);
      if (found) return found;
    }
    return openOrders[0];
  }

  if (q === 'takeaway' || q.includes('ກັບບ້ານ')) {
    return openOrders.find((o) => o.orderType === 'takeaway');
  }

  const tbl = findTableMatch(app.tables, app.activeBranchId, q);
  if (tbl) {
    return openOrders.find((o) => o.id === tbl.currentOrderId || o.tableId === tbl.id);
  }

  return openOrders.find(
    (o) => normalizeSearch(o.orderNumber).includes(q) || normalizeSearch(o.tableName).includes(q)
  );
}

function guessStationFromName(nameLo: string, nameEn: string): StationType {
  const s = `${nameLo} ${nameEn}`.toLowerCase();
  if (
    s.includes('ກາເຟ') ||
    s.includes('ຊາ') ||
    s.includes('ນ້ຳ') ||
    s.includes('ປັ່ນ') ||
    s.includes('latte') ||
    s.includes('tea') ||
    s.includes('coffee') ||
    s.includes('soda')
  ) {
    return 'bar';
  }
  if (s.includes('ເຄັກ') || s.includes('ຂະໜົມ') || s.includes('cake') || s.includes('croissant')) {
    return 'dessert';
  }
  return 'kitchen';
}
