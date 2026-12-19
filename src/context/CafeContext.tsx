import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  QueryConstraint,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  reportFirestoreError,
} from '../lib/firebase';
import {
  Account,
  AuditLog,
  Branch,
  BusinessSettings,
  CashShift,
  Category,
  CurrencyCode,
  DiningTable,
  Employee,
  Expense,
  ExpenseCategory,
  Ingredient,
  KitchenTicket,
  LanguageCode,
  Member,
  ModifierGroup,
  ModuleKey,
  OnlineOrder,
  Order,
  OrderItem,
  OrderType,
  Payment,
  PaymentMethodType,
  PermissionAction,
  PermissionsMap,
  PointTransaction,
  Product,
  Promotion,
  PublicTable,
  PublicTableSlot,
  RecipeGuide,
  ReservationStatus,
  StaffInvite,
  StaffRole,
  StationType,
  StockTransaction,
  TableReservation,
  TableStatus,
  UserProfile,
} from '../types/cafe';
import {
  DEFAULT_EXCHANGE_RATES,
  DEFAULT_LOYALTY_CONFIG,
  calculatePointsEarned,
  computeTierFromLifetimePoints,
  convertToBase,
  getPermissionsForRole,
} from '../utils/cafeMath';
import { timestampToMs } from '../utils/csvHelper';
import {
  BASIL_STIRFRY_IMAGE,
  CROISSANT_IMAGE,
  HERO_CAFE_IMAGE,
  ICED_LATTE_IMAGE,
  MATCHA_LATTE_IMAGE,
} from '../utils/starterSeed';

const OWNER_BOOTSTRAP_EMAIL = 'souksakhonecoffeeshop@gmail.com';
const SETTINGS_DOC_ID = 'main';
const DEFAULT_BRANCH_ID = 'branch_main';

function cleanId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function sanitizeEmailKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
}

function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const proto = Object.getPrototypeOf(val);
    if (proto !== Object.prototype && proto !== null) {
      return val;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return val;
}

const LEGACY_DEFAULT_BUSINESS_TITLES = new Set([
  'Sabaidee Lody & Café Shop',
  'ສະບາຍດີ ໂລດີ & ຄາເຟ່',
  'ສະບາຍດີ ໂລດີ ກາເຟ ຊອບ',
  'SabaiBistro & Café',
  'ສະບາຍດີ ບິສໂຕຣ & ຄາເຟ',
  'ສະບາຍດີ ບິສໂຕຣ',
  'Sabaidee Lody',
  'Lody Café',
]);

function normalizeBusinessTitle(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (!trimmed || LEGACY_DEFAULT_BUSINESS_TITLES.has(trimmed)) {
    return 'Lody Coffee Shop';
  }
  return trimmed;
}

const DEFAULT_SETTINGS: BusinessSettings = {
  id: SETTINGS_DOC_ID,
  businessName: 'Lody Coffee Shop',
  businessNameLo: 'Lody Coffee Shop',
  tagline: 'Specialty Coffee, Artisan Bakery & Lao Kitchen',
  taglineLo: 'ກາເຟສົດ, ເບເກີຣີ ແລະ ອາຫານລາວຄຸນນະພາບ',
  heroSubtitle: 'Freshly brewed every morning — order at your table or online for quick pickup.',
  heroSubtitleLo: 'ກາເຟສົດຫອມກຸ່ນທຸກເຊົ້າ — ສັ່ງອອນລາຍ ຫຼື ຈອງໂຕະລ່ວງໜ້າໄດ້ທັນທີ',
  heroImageUrl: HERO_CAFE_IMAGE,
  ownerName: 'Owner',
  ownerEmail: OWNER_BOOTSTRAP_EMAIL,
  baseCurrency: 'LAK',
  exchangeRates: { ...DEFAULT_EXCHANGE_RATES },
  taxRate: 0,
  serviceChargeRate: 0,
  posBillAutoHideMinutes: 30,
  receiptFooter: 'ຂອບໃຈທີ່ອຸດໜູນ / Thank you for visiting!',
  loyaltyConfig: DEFAULT_LOYALTY_CONFIG,
  printerConfig: {
    receiptWidth: '80mm',
    autoPrintKitchen: false,
    cashDrawerPulse: true,
  },
  managerPinConfig: {
    enabled: false,
    requireForVoid: true,
    requireForDiscount: true,
    requireForCredit: true,
    discountThresholdPct: 15,
  },
  updatedByUid: 'system',
};

export interface SavePosOrderInput {
  existingOrderId?: string;
  branchId: string;
  orderType: OrderType;
  tableId?: string;
  tableName?: string;
  guestCount?: number;
  member?: Member | null;
  customerName?: string;
  customerPhone?: string;
  items: OrderItem[];
  discountAmount?: number;
  memberDiscountAmount?: number;
  promoId?: string;
  promoName?: string;
  promoCode?: string;
  promoDiscountAmount?: number;
  pointsRedeemed?: number;
  pointsDiscountAmount?: number;
  note?: string;
  isHeld?: boolean;
  sendToKitchen?: boolean;
  skipTableSync?: boolean;
}

export interface CompleteOrderPaymentInput {
  orderId: string;
  accountId: string;
  method: PaymentMethodType;
  currency: CurrencyCode;
  amountPaid: number;
  cashTendered?: number;
  reference?: string;
  member?: Member | null;
  customerName?: string;
  customerPhone?: string;
  pointsRedeemed?: number;
  pointsDiscountAmount?: number;
  memberDiscountAmount?: number;
  promoId?: string;
  promoName?: string;
  promoCode?: string;
  promoDiscountAmount?: number;
  isCredit?: boolean;
  creditDueDate?: string;
  creditNote?: string;
  extraOrderIdsToPay?: string[];
  forceRefresh?: boolean;
}

export interface CreditRepaymentInput {
  orderId: string;
  accountId: string;
  method: PaymentMethodType;
  currency: CurrencyCode;
  amountPaid: number;
  cashTendered?: number;
  reference?: string;
  note?: string;
}

export interface SubmitPublicOnlineOrderInput {
  branchId: string;
  orderType: 'pickup' | 'delivery';
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  note?: string;
  items: OrderItem[];
  currency?: CurrencyCode;
  subtotal?: number;
  promoCode?: string;
  promoName?: string;
  promoDiscountAmount?: number;
  netTotal?: number;
  paymentMethod: PaymentMethodType;
  paymentReference?: string;
}

export interface CreateReservationInput {
  branchId: string;
  tableId: string;
  tableCode: string;
  tableName: string;
  zone: string;
  guestName: string;
  guestPhone: string;
  date: string;
  time: string;
  guests: number;
  note?: string;
  preOrderItems?: OrderItem[];
  preOrderTotal?: number;
}

export interface CafeContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  authBusy: boolean;
  accessDeniedMessage: string | null;
  userProfile: UserProfile | null;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  displayCurrency: CurrencyCode;
  setDisplayCurrency: (curr: CurrencyCode) => void;
  settings: BusinessSettings;
  branches: Branch[];
  activeBranchId: string;
  setActiveBranchId: (id: string) => void;
  categories: Category[];
  modifierGroups: ModifierGroup[];
  products: Product[];
  recipes: RecipeGuide[];
  ingredients: Ingredient[];
  stockTransactions: StockTransaction[];
  tables: DiningTable[];
  publicTables: PublicTable[];
  reservations: TableReservation[];
  publicTableSlots: PublicTableSlot[];
  orders: Order[];
  onlineOrders: OnlineOrder[];
  kitchenTickets: KitchenTicket[];
  payments: Payment[];
  accounts: Account[];
  cashShifts: CashShift[];
  expenses: Expense[];
  employees: Employee[];
  staffUsers: UserProfile[];
  staffInvites: StaffInvite[];
  members: Member[];
  pointTransactions: PointTransaction[];
  promotions: Promotion[];
  auditLogs: AuditLog[];

  hasPermission: (module: ModuleKey, action?: PermissionAction) => boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithGoogleRedirect: () => Promise<void>;
  cancelAuthBusy: () => void;
  logout: () => Promise<void>;

  // POS & Orders
  savePosOrder: (input: SavePosOrderInput) => Promise<string>;
  completeOrderPayment: (input: CompleteOrderPaymentInput) => Promise<void>;
  recordCreditRepayment: (input: CreditRepaymentInput) => Promise<void>;
  cancelOrder: (orderId: string, reason?: string) => Promise<void>;
  voidCompletedOrder: (orderId: string, reason: string) => Promise<void>;
  moveOrderTable: (orderId: string, targetTableId: string) => Promise<void>;
  mergeOrderTables: (sourceOrderId: string, targetOrderId: string) => Promise<void>;
  splitOrderToTable: (
    sourceOrderId: string,
    splitItems: Array<{ lineId: string; qty: number }>,
    targetTableId: string
  ) => Promise<string>;
  updateCreditOrderInfo: (
    orderId: string,
    patch: {
      customerName?: string;
      customerPhone?: string;
      creditDueDate?: string;
      creditNote?: string;
      note?: string;
    }
  ) => Promise<void>;

  // Online Orders & KDS
  submitPublicOnlineOrder: (input: SubmitPublicOnlineOrderInput) => Promise<OnlineOrder>;
  updateOnlineOrderStatus: (
    onlineOrderId: string,
    status: OnlineOrder['status'],
    paymentStatus?: OnlineOrder['paymentStatus'],
    linkedOrderId?: string,
    flags?: { posOpened?: boolean; handedOver?: boolean; billingStarted?: boolean }
  ) => Promise<string | undefined>;
  updateKitchenTicketStatus: (
    ticketId: string,
    status: KitchenTicket['status']
  ) => Promise<void>;

  // Tables & Reservations
  saveTable: (input: Partial<DiningTable> & { branchId: string; code: string; name: string; zone: string; seats: number }) => Promise<string>;
  deleteTable: (tableId: string) => Promise<void>;
  updateTableStatus: (tableId: string, status: TableStatus) => Promise<void>;
  updateTableGuests: (tableId: string, actualGuests: number) => Promise<void>;
  createPublicReservation: (input: CreateReservationInput) => Promise<TableReservation>;
  createStaffReservation: (
    input: CreateReservationInput & { status?: ReservationStatus }
  ) => Promise<TableReservation>;
  updateReservationStatus: (
    reservationId: string,
    status: ReservationStatus,
    explicitLinkedOrderId?: string
  ) => Promise<string | undefined>;
  updateReservationDetails: (
    reservationId: string,
    patch: {
      tableId: string;
      tableCode?: string;
      tableName?: string;
      zone?: string;
      guestName: string;
      guestPhone: string;
      date: string;
      time: string;
      guests: number;
      note?: string;
    }
  ) => Promise<void>;
  prepareReservationOrder: (reservationId: string) => Promise<string>;
  fireReservationPreOrderToKitchen: (reservationId: string) => Promise<string>;

  // Menu, Recipes & Inventory
  saveCategory: (input: Partial<Category> & { name: string; nameLo: string; sortOrder: number; isActive: boolean }) => Promise<string>;
  deleteCategory: (categoryId: string) => Promise<void>;
  saveModifierGroup: (input: Partial<ModifierGroup> & { name: string; nameLo: string; required: boolean; multiSelect: boolean; options: ModifierGroup['options'] }) => Promise<string>;
  deleteModifierGroup: (groupId: string) => Promise<void>;
  importModifierGroupsCsv: (
    groups: Array<{
      nameLo: string;
      name: string;
      required: boolean;
      multiSelect: boolean;
      options: Array<{ nameLo: string; name: string; priceDelta: number }>;
    }>,
    mode: 'add' | 'upsert'
  ) => Promise<{ created: number; updated: number; skipped: number }>;
  saveProduct: (input: Partial<Product> & { sku: string; name: string; nameLo: string; categoryId: string; station: StationType; price: number; cost: number; showOnline: boolean; isActive: boolean }) => Promise<string>;
  deleteProduct: (productId: string) => Promise<void>;
  importProductsCsv: (
    rows: Array<Record<string, unknown>>,
    mode: 'add' | 'add_only' | 'upsert'
  ) => Promise<{ created: number; updated: number; skipped: number; recipesCreated: number }>;
  saveRecipeGuide: (input: Partial<RecipeGuide> & { productId: string; prepMinutes: number; ingredients: RecipeGuide['ingredients']; steps: RecipeGuide['steps']; totalCost: number }) => Promise<string>;
  autoGenerateMissingRecipes: (productIds?: string[]) => Promise<number>;
  saveIngredient: (input: Partial<Ingredient> & { sku: string; name: string; nameLo: string; category: string; baseUnit: Ingredient['baseUnit']; purchaseUnit: Ingredient['purchaseUnit']; conversionFactor: number; minStock: number; wacCostPerBaseUnit: number; branchStocks: Record<string, number>; kitchenStatus: Ingredient['kitchenStatus'] }) => Promise<string>;
  deleteIngredient: (ingredientId: string) => Promise<void>;
  setIngredientKitchenStatus: (ingredientId: string, status: Ingredient['kitchenStatus']) => Promise<void>;
  recordStockMovement: (input: {
    ingredientId: string;
    branchId: string;
    type: 'in' | 'out' | 'adjust';
    source: 'expense' | 'manual' | 'csv' | 'sale' | 'void';
    qtyDelta: number;
    newQty?: number;
    totalCost?: number;
    txDate?: string;
    paidByName?: string;
    note?: string;
  }) => Promise<void>;
  importIngredientsCsv: (
    rows: Array<Record<string, unknown>>,
    branchId: string,
    mode: 'add' | 'replace' | 'add_only' | 'upsert',
    txDate?: string,
    paidByName?: string
  ) => Promise<{ created: number; updated: number; skipped: number }>;

  // Members & Promotions
  createMember: (input: {
    name: string;
    phone: string;
    email?: string;
    birthday?: string;
    favoriteNote?: string;
  }) => Promise<Member>;
  updateMember: (memberId: string, patch: Partial<Member>) => Promise<void>;
  adjustMemberPoints: (input: {
    memberId: string;
    type: 'earn' | 'redeem' | 'bonus' | 'adjust';
    pointsDelta: number;
    note?: string;
  }) => Promise<void>;
  savePromotion: (input: Partial<Promotion> & { branchId: string; name: string; nameLo: string; type: Promotion['type']; value: number; applyPos: boolean; applyOnline: boolean; isActive: boolean }) => Promise<string>;
  deletePromotion: (promoId: string) => Promise<void>;

  // Finance
  openCashShift: (branchId: string, accountId: string, openingFloat: number) => Promise<string>;
  closeCashShift: (shiftId: string, countedCash: number) => Promise<void>;
  updateCashShift: (
    shiftId: string,
    patch: Partial<Pick<CashShift, 'shiftDate' | 'openedByName' | 'closedByName' | 'openingFloat' | 'expectedCash' | 'countedCash'>>
  ) => Promise<void>;
  deleteCashShift: (shiftId: string) => Promise<void>;
  createExpense: (input: {
    branchId: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    currency: CurrencyCode;
    accountId: string;
    paidDate?: string;
    paidByName?: string;
    ingredientId?: string;
    purchaseQty?: number;
    purchaseUnit?: string;
    stockAddBaseQty?: number;
  }) => Promise<string>;
  updateExpense: (
    expenseId: string,
    patch: Partial<Pick<Expense, 'category' | 'description' | 'amount' | 'currency' | 'accountId' | 'paidDate' | 'paidByName'>>
  ) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;
  saveAccount: (input: Partial<Account> & { branchId: string; name: string; nameLo: string; type: Account['type']; currency: CurrencyCode; balance: number }) => Promise<string>;
  deleteAccount: (accountId: string) => Promise<void>;

  // Staff & Settings
  saveEmployee: (input: Partial<Employee> & { branchId: string; name: string; position: string; baseSalary: number; isActive: boolean; permissions?: PermissionsMap }) => Promise<string>;
  deleteEmployee: (employeeId: string) => Promise<void>;
  saveStaffInvite: (input: {
    email: string;
    displayName: string;
    photoUrl?: string;
    role: StaffRole;
    branchId: string;
    isActive: boolean;
    permissions: PermissionsMap;
  }) => Promise<string>;
  deleteStaffInvite: (inviteId: string) => Promise<void>;
  updateStaffUser: (uid: string, patch: Partial<UserProfile>) => Promise<void>;
  deleteStaffUser: (uid: string) => Promise<void>;
  saveBusinessSettings: (patch: Partial<BusinessSettings>) => Promise<void>;
  saveBranch: (input: Partial<Branch> & { code: string; name: string; nameLo: string; isActive: boolean }) => Promise<string>;
  deleteBranch: (branchId: string) => Promise<void>;
  exportFullBackup: () => Record<string, unknown>;
  restoreFullBackup: (payload: Record<string, unknown>) => Promise<number>;
}

const CafeContext = createContext<CafeContextValue | undefined>(undefined);

export const CafeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const saved = localStorage.getItem('sabaidee_lang');
      return saved === 'en' ? 'en' : 'lo';
    } catch {
      return 'lo';
    }
  });
  const [displayCurrency, setDisplayCurrencyState] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem('sabaidee_currency');
      if (saved === 'THB' || saved === 'USD' || saved === 'LAK') return saved;
    } catch {
      // ignore
    }
    return 'LAK';
  });

  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_SETTINGS);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState<string>(DEFAULT_BRANCH_ID);
  const [categories, setCategories] = useState<Category[]>([]);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [recipes, setRecipes] = useState<RecipeGuide[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [publicTables, setPublicTables] = useState<PublicTable[]>([]);
  const [reservations, setReservations] = useState<TableReservation[]>([]);
  const [publicTableSlots, setPublicTableSlots] = useState<PublicTableSlot[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);
  const [kitchenTickets, setKitchenTickets] = useState<KitchenTicket[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cashShifts, setCashShifts] = useState<CashShift[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [pointTransactions, setPointTransactions] = useState<PointTransaction[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const seededCheckRef = useRef(false);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('sabaidee_lang', lang);
    } catch {
      // ignore
    }
  }, []);

  const setDisplayCurrency = useCallback((curr: CurrencyCode) => {
    setDisplayCurrencyState(curr);
    try {
      localStorage.setItem('sabaidee_currency', curr);
    } catch {
      // ignore
    }
  }, []);

  const hasPermission = useCallback(
    (module: ModuleKey, action: PermissionAction = 'view'): boolean => {
      if (!userProfile || !userProfile.isActive) return false;
      if (userProfile.role === 'owner') return true;
      const mod = userProfile.permissions?.[module];
      if (!mod) return false;
      return Boolean(mod[action]);
    },
    [userProfile]
  );

  const writeAudit = useCallback(
    async (action: string, entityType: string, entityId: string, details: string, branchId?: string) => {
      if (!firebaseUser) return;
      try {
        const logId = cleanId('log');
        await setDoc(
          doc(db, 'auditLogs', logId),
          stripUndefinedDeep({
            branchId: branchId || activeBranchId || 'all',
            actorUid: firebaseUser.uid,
            actorEmail: firebaseUser.email || 'staff',
            action: action.slice(0, 80),
            entityType: entityType.slice(0, 60),
            entityId: entityId.slice(0, 80),
            details: details.slice(0, 500),
            createdAt: serverTimestamp(),
          })
        );
      } catch {
        // audit log failure should not block workflow
      }
    },
    [firebaseUser, activeBranchId]
  );

  // Public listeners (always active)
  useEffect(() => {
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'businessSettings', SETTINGS_DOC_ID),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Omit<BusinessSettings, 'id'>;
            setSettings({
              ...DEFAULT_SETTINGS,
              ...data,
              businessName: normalizeBusinessTitle(data.businessName),
              businessNameLo: normalizeBusinessTitle(data.businessNameLo),
              id: snap.id,
              exchangeRates: { ...DEFAULT_EXCHANGE_RATES, ...(data.exchangeRates || {}) },
              loyaltyConfig: {
                ...DEFAULT_LOYALTY_CONFIG,
                ...(data.loyaltyConfig || {}),
                tiers: {
                  ...DEFAULT_LOYALTY_CONFIG.tiers,
                  ...(data.loyaltyConfig?.tiers || {}),
                },
              },
            });
          }
        },
        (err) => {
          reportFirestoreError(err, OperationType.GET, `businessSettings/${SETTINGS_DOC_ID}`);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'branches'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Omit<Branch, 'id'>), id: d.id }))
            .sort((a, b) => a.code.localeCompare(b.code));
          setBranches(list);
          if (list.length > 0) {
            setActiveBranchId((prev) =>
              list.some((b) => b.id === prev) ? prev : list[0].id
            );
          }
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'branches');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'categories'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Omit<Category, 'id'>), id: d.id }))
            .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
          setCategories(list);
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'categories');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'modifierGroups'),
        (snap) => {
          setModifierGroups(
            snap.docs.map((d) => ({ ...(d.data() as Omit<ModifierGroup, 'id'>), id: d.id }))
          );
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'modifierGroups');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'products'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Omit<Product, 'id'>), id: d.id }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setProducts(list);
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'products');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'promotions'),
        (snap) => {
          setPromotions(
            snap.docs.map((d) => ({ ...(d.data() as Omit<Promotion, 'id'>), id: d.id }))
          );
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'promotions');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'publicTables'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Omit<PublicTable, 'id'>), id: d.id }))
            .sort((a, b) => a.code.localeCompare(b.code));
          setPublicTables(list);
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'publicTables');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'publicTableSlots'),
        (snap) => {
          setPublicTableSlots(
            snap.docs.map((d) => ({ ...(d.data() as Omit<PublicTableSlot, 'id'>), id: d.id }))
          );
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'publicTableSlots');
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, []);

  // Auth & Staff Onboarding
  useEffect(() => {
    void getRedirectResult(auth).catch(() => {});

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAccessDeniedMessage(null);

      if (!fbUser) {
        setUserProfile(null);
        setAuthReady(true);
        setAuthBusy(false);
        return;
      }

      if (!fbUser.email || !fbUser.emailVerified) {
        setUserProfile(null);
        setAccessDeniedMessage(
          'Your Google email must be verified to access the staff portal.'
        );
        setAuthReady(true);
        setAuthBusy(false);
        return;
      }

      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          const profile = snap.data() as UserProfile;
          if (!profile.isActive) {
            setUserProfile(null);
            setAccessDeniedMessage(
              `ບັນຊີ ${fbUser.email} ຖືກປິດໃຊ້ງານຊົ່ວຄາວ. ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ.`
            );
          } else {
            setUserProfile({ ...profile, uid: fbUser.uid });
            if (profile.branchId && profile.branchId !== 'all') {
              setActiveBranchId(profile.branchId);
            }
          }
          setAuthReady(true);
          setAuthBusy(false);
          return;
        }

        const emailLower = fbUser.email.trim().toLowerCase();
        if (emailLower === OWNER_BOOTSTRAP_EMAIL) {
          const ownerProfile: UserProfile = {
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName || 'Owner',
            ...(fbUser.photoURL && fbUser.photoURL.length <= 120000
              ? { photoUrl: fbUser.photoURL }
              : {}),
            role: 'owner',
            branchId: 'all',
            isActive: true,
            permissions: getPermissionsForRole('owner'),
          };
          await setDoc(userRef, {
            ...ownerProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setUserProfile(ownerProfile);
          setAuthReady(true);
          setAuthBusy(false);
          return;
        }

        const invId = sanitizeEmailKey(emailLower);
        const invSnap = await getDoc(doc(db, 'staffInvites', invId));
        if (invSnap.exists()) {
          const inv = invSnap.data() as StaffInvite;
          if (!inv.isActive) {
            setUserProfile(null);
            setAccessDeniedMessage(
              `ຄຳເຊີນສຳລັບ ${fbUser.email} ຍັງບໍ່ເປີດໃຊ້ງານ.`
            );
          } else {
            const newProfile: UserProfile = {
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName || inv.displayName || fbUser.email.split('@')[0],
              ...(inv.photoUrl
                ? { photoUrl: inv.photoUrl }
                : fbUser.photoURL && fbUser.photoURL.length <= 120000
                ? { photoUrl: fbUser.photoURL }
                : {}),
              role: inv.role,
              branchId: inv.branchId || DEFAULT_BRANCH_ID,
              isActive: true,
              permissions: inv.permissions || getPermissionsForRole(inv.role),
            };
            await setDoc(userRef, {
              ...newProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setUserProfile(newProfile);
            if (newProfile.branchId !== 'all') {
              setActiveBranchId(newProfile.branchId);
            }
          }
          setAuthReady(true);
          setAuthBusy(false);
          return;
        }

        setUserProfile(null);
        setAccessDeniedMessage(
          `ບັນຊີ ${fbUser.email} ຍັງບໍ່ໄດ້ຮັບອະນຸຍາດເຂົ້າໃຊ້ລະບົບ. ກະລຸນາໃຫ້ເຈົ້າຂອງຮ້ານເພີ່ມອີເມວໃນໜ້າ "ພະນັກງານ".`
        );
      } catch (err) {
        console.error('[Auth] Failed resolving staff profile:', err);
        setUserProfile(null);
        setAccessDeniedMessage('Unable to verify staff permissions. Please try again.');
      } finally {
        setAuthReady(true);
        setAuthBusy(false);
      }
    });

    return () => unsub();
  }, []);

  // Starter seed for freshly provisioned empty Firestore (owner only)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile || userProfile.role !== 'owner') return;
    if (seededCheckRef.current) return;
    seededCheckRef.current = true;

    const bootstrapEmptyDb = async () => {
      try {
        const [settingsSnap, branchesSnap] = await Promise.all([
          getDoc(doc(db, 'businessSettings', SETTINGS_DOC_ID)),
          getDocs(collection(db, 'branches')),
        ]);
        const batch = writeBatch(db);
        let ops = 0;

        if (!settingsSnap.exists()) {
          batch.set(
            doc(db, 'businessSettings', SETTINGS_DOC_ID),
            stripUndefinedDeep({
              ...DEFAULT_SETTINGS,
              ownerName: userProfile.displayName || 'Owner',
              ownerEmail: userProfile.email,
              updatedByUid: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          ops++;
        }

        if (branchesSnap.empty) {
          batch.set(doc(db, 'branches', DEFAULT_BRANCH_ID), {
            code: 'VTE-01',
            name: 'Vientiane Flagship',
            nameLo: 'ສາຂາຫຼັກ ວຽງຈັນ',
            address: 'Chanthabouly, Vientiane Capital, Laos',
            phone: '+856 20 5555 0001',
            openHours: '07:00 - 21:00',
            isActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          ops++;

          // Default accounts
          const defaultAccs = [
            { id: 'acc_cash_lak', name: 'Cash Drawer (LAK)', nameLo: 'ລິ້ນຊັກເງິນສົດ (ກີບ)', type: 'cash_drawer', currency: 'LAK', balance: 500000 },
            { id: 'acc_bcel_qr', name: 'BCEL One QR (LAK)', nameLo: 'BCEL One QR (ກີບ)', type: 'qr', currency: 'LAK', balance: 0 },
            { id: 'acc_bank_thb', name: 'Bank Transfer (THB)', nameLo: 'ບັນຊີທະນາຄານ (ບາດ)', type: 'bank', currency: 'THB', balance: 0 },
          ];
          for (const a of defaultAccs) {
            batch.set(doc(db, 'accounts', a.id), {
              branchId: DEFAULT_BRANCH_ID,
              name: a.name,
              nameLo: a.nameLo,
              type: a.type,
              currency: a.currency,
              openingBalance: a.balance,
              balance: a.balance,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            ops++;
          }

          // Default tables
          const defaultTables = [
            { id: 'tbl_t1', code: 'T1', name: 'Table 1', nameLo: 'ໂຕະ 1', zone: 'Indoor', zoneLo: 'ໃນຮ້ານ', seats: 2 },
            { id: 'tbl_t2', code: 'T2', name: 'Table 2', nameLo: 'ໂຕະ 2', zone: 'Indoor', zoneLo: 'ໃນຮ້ານ', seats: 4 },
            { id: 'tbl_t3', code: 'T3', name: 'Table 3', nameLo: 'ໂຕະ 3', zone: 'Indoor', zoneLo: 'ໃນຮ້ານ', seats: 4 },
            { id: 'tbl_g1', code: 'G1', name: 'Garden 1', nameLo: 'ສວນ 1', zone: 'Garden', zoneLo: 'ໂຊນສວນ', seats: 6 },
          ];
          for (const t of defaultTables) {
            batch.set(doc(db, 'tables', t.id), {
              branchId: DEFAULT_BRANCH_ID,
              code: t.code,
              name: t.name,
              nameLo: t.nameLo,
              zone: t.zone,
              zoneLo: t.zoneLo,
              seats: t.seats,
              status: 'available',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'publicTables', t.id), {
              branchId: DEFAULT_BRANCH_ID,
              code: t.code,
              name: t.name,
              nameLo: t.nameLo,
              zone: t.zone,
              zoneLo: t.zoneLo,
              seats: t.seats,
              status: 'available',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            ops += 2;
          }

          const catsSnap = await getDocs(collection(db, 'categories'));
          if (catsSnap.empty) {
            const cats = [
              { id: 'cat_coffee', name: 'Coffee & Espresso', nameLo: 'ກາເຟສົດ', sortOrder: 1 },
              { id: 'cat_tea', name: 'Matcha & Tea', nameLo: 'ຊາ & ມັດຊະ', sortOrder: 2 },
              { id: 'cat_bakery', name: 'Bakery & Dessert', nameLo: 'ເບເກີຣີ & ຂອງຫວານ', sortOrder: 3 },
              { id: 'cat_food', name: 'Lao Kitchen', nameLo: 'ອາຫານຈານດຽວ', sortOrder: 4 },
            ];
            for (const c of cats) {
              batch.set(doc(db, 'categories', c.id), {
                name: c.name,
                nameLo: c.nameLo,
                sortOrder: c.sortOrder,
                isActive: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              ops++;
            }

            const prods = [
              { id: 'prd_iced_latte', sku: 'CF-01', name: 'Iced Latte', nameLo: 'ລາເຕ້ເຢັນ', categoryId: 'cat_coffee', station: 'bar', price: 35000, cost: 11000, imageUrl: ICED_LATTE_IMAGE },
              { id: 'prd_matcha', sku: 'TE-01', name: 'Matcha Latte', nameLo: 'ມັດຊະລາເຕ້', categoryId: 'cat_tea', station: 'bar', price: 40000, cost: 14000, imageUrl: MATCHA_LATTE_IMAGE },
              { id: 'prd_croissant', sku: 'BK-01', name: 'Butter Croissant', nameLo: 'ຄົວຊອງເນີຍສົດ', categoryId: 'cat_bakery', station: 'dessert', price: 32000, cost: 12000, imageUrl: CROISSANT_IMAGE },
              { id: 'prd_basil', sku: 'FD-01', name: 'Crispy Basil Rice', nameLo: 'ເຂົ້າຜັດກະເພົາ', categoryId: 'cat_food', station: 'kitchen', price: 55000, cost: 22000, imageUrl: BASIL_STIRFRY_IMAGE },
            ];
            for (const p of prods) {
              batch.set(doc(db, 'products', p.id), {
                sku: p.sku,
                name: p.name,
                nameLo: p.nameLo,
                categoryId: p.categoryId,
                station: p.station,
                price: p.price,
                cost: p.cost,
                prepMinutes: 5,
                imageUrl: p.imageUrl,
                modifierGroupIds: [],
                showOnline: true,
                isActive: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              ops++;
            }
          }
        }

        if (ops > 0) {
          await batch.commit();
        }
      } catch (err) {
        console.warn('[Bootstrap] Starter seed skipped:', err);
      }
    };

    void bootstrapEmptyDb();
  }, [authReady, firebaseUser, userProfile]);

  // Staff authenticated listeners (strictly gated by permissions & branch scope per firestore.rules)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile || !userProfile.isActive) {
      setRecipes([]);
      setIngredients([]);
      setStockTransactions([]);
      setTables([]);
      setReservations([]);
      setOrders([]);
      setOnlineOrders([]);
      setKitchenTickets([]);
      setPayments([]);
      setAccounts([]);
      setCashShifts([]);
      setExpenses([]);
      setEmployees([]);
      setStaffUsers([]);
      setStaffInvites([]);
      setMembers([]);
      setPointTransactions([]);
      setAuditLogs([]);
      return;
    }

    const unsubs: Array<() => void> = [];
    const isGlobal = userProfile.role === 'owner' || userProfile.branchId === 'all';
    const branchFilter = (): QueryConstraint[] =>
      isGlobal ? [] : [where('branchId', '==', userProfile.branchId)];

    const subscribeCol = <T extends { id: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      scoped: boolean,
      sorter?: (a: T, b: T) => number
    ) => {
      const q = scoped
        ? query(collection(db, colName), ...branchFilter())
        : collection(db, colName);
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            const list = snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id } as T));
            if (sorter) list.sort(sorter);
            setter(list);
          },
          (err) => {
            reportFirestoreError(err, OperationType.LIST, colName);
          }
        )
      );
    };

    if (
      hasPermission('recipes') ||
      hasPermission('menu') ||
      hasPermission('kds') ||
      hasPermission('pos')
    ) {
      subscribeCol<RecipeGuide>('recipes', setRecipes, false);
    }

    if (
      hasPermission('inventory') ||
      hasPermission('recipes') ||
      hasPermission('menu') ||
      hasPermission('finance') ||
      hasPermission('dashboard')
    ) {
      subscribeCol<Ingredient>('ingredients', setIngredients, false, (a, b) =>
        a.nameLo.localeCompare(b.nameLo)
      );
      subscribeCol<StockTransaction>('stockTransactions', setStockTransactions, true, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    if (
      hasPermission('tables') ||
      hasPermission('pos') ||
      hasPermission('kds') ||
      hasPermission('online_orders') ||
      hasPermission('dashboard')
    ) {
      subscribeCol<DiningTable>('tables', setTables, true, (a, b) =>
        a.code.localeCompare(b.code)
      );
    }

    if (
      hasPermission('tables') ||
      hasPermission('pos') ||
      hasPermission('online_orders') ||
      hasPermission('dashboard')
    ) {
      subscribeCol<TableReservation>('tableReservations', setReservations, true, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    if (hasPermission('pos') || hasPermission('finance') || hasPermission('dashboard') || hasPermission('kds')) {
      subscribeCol<Order>('orders', setOrders, true, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    if (
      hasPermission('online_orders') ||
      hasPermission('pos') ||
      hasPermission('kds') ||
      hasPermission('dashboard')
    ) {
      subscribeCol<OnlineOrder>('onlineOrders', setOnlineOrders, true, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    if (
      hasPermission('kds') ||
      hasPermission('pos') ||
      hasPermission('tables') ||
      hasPermission('online_orders') ||
      hasPermission('dashboard')
    ) {
      subscribeCol<KitchenTicket>('kitchenTickets', setKitchenTickets, true, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    if (hasPermission('finance') || hasPermission('pos') || hasPermission('dashboard')) {
      subscribeCol<Payment>('payments', setPayments, true, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
      subscribeCol<Account>('accounts', setAccounts, true);
      subscribeCol<CashShift>('cashShifts', setCashShifts, true, (a, b) =>
        timestampToMs(b.openedAt) - timestampToMs(a.openedAt)
      );
      subscribeCol<Expense>('expenses', setExpenses, true, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    if (hasPermission('employees') || hasPermission('finance')) {
      subscribeCol<Employee>('employees', setEmployees, true);
    }

    if (hasPermission('members') || hasPermission('pos') || hasPermission('dashboard')) {
      subscribeCol<Member>('members', setMembers, true);
      subscribeCol<PointTransaction>('pointTransactions', setPointTransactions, true, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    if (hasPermission('settings')) {
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            setStaffUsers(
              snap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id }))
            );
          },
          (err) => {
            reportFirestoreError(err, OperationType.LIST, 'users');
          }
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'staffInvites'),
          (snap) => {
            setStaffInvites(
              snap.docs.map((d) => ({ ...(d.data() as Omit<StaffInvite, 'id'>), id: d.id }))
            );
          },
          (err) => {
            reportFirestoreError(err, OperationType.LIST, 'staffInvites');
          }
        )
      );
      subscribeCol<AuditLog>('auditLogs', setAuditLogs, false, (a, b) =>
        timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, userProfile, hasPermission]);

  const loginWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAccessDeniedMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      setAuthBusy(false);
      if (code !== 'auth/popup-closed-by-user') {
        setAccessDeniedMessage(
          err instanceof Error ? err.message : 'Google Sign-In failed.'
        );
      }
    }
  }, []);

  const loginWithGoogleRedirect = useCallback(async () => {
    setAuthBusy(true);
    setAccessDeniedMessage(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      setAuthBusy(false);
      setAccessDeniedMessage(err instanceof Error ? err.message : 'Redirect login failed.');
    }
  }, []);

  const cancelAuthBusy = useCallback(() => {
    setAuthBusy(false);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUserProfile(null);
  }, []);

  const calcTotalsFromCart = useCallback(
    (
      items: OrderItem[],
      manualDiscount: number,
      memberDiscount: number,
      promoDiscount: number,
      pointsDiscount: number
    ) => {
      const activeItems = items.filter((i) => !i.voided && i.qty > 0);
      const subtotal = Math.round(
        activeItems.reduce((sum, i) => sum + (Number(i.lineTotal) || 0), 0)
      );
      const preTaxDiscounts = Math.min(
        subtotal,
        Math.max(0, memberDiscount) +
          Math.max(0, promoDiscount) +
          Math.max(0, pointsDiscount)
      );
      const afterPreTaxDiscounts = Math.max(0, subtotal - preTaxDiscounts);
      const serviceRate = settings.serviceChargeRate || 0;
      const taxRate = settings.taxRate || 0;
      const serviceChargeAmount = Math.round((afterPreTaxDiscounts * serviceRate) / 100);
      const taxAmount = Math.round(((afterPreTaxDiscounts + serviceChargeAmount) * taxRate) / 100);
      const totalBeforeExtraDiscount = Math.max(
        0,
        afterPreTaxDiscounts + serviceChargeAmount + taxAmount
      );
      const appliedManualDiscount = Math.min(
        totalBeforeExtraDiscount,
        Math.max(0, manualDiscount)
      );
      const netTotal = Math.max(0, totalBeforeExtraDiscount - appliedManualDiscount);
      const cogsCost = Math.round(
        activeItems.reduce((sum, i) => sum + (Number(i.unitCost) || 0) * i.qty, 0)
      );
      return {
        subtotal,
        serviceChargeAmount,
        taxAmount,
        netTotal,
        cogsCost,
        appliedManualDiscount,
      };
    },
    [settings.serviceChargeRate, settings.taxRate]
  );

  const savePosOrder = useCallback(
    async (input: SavePosOrderInput): Promise<string> => {
      if (!firebaseUser) throw new Error('Not signed in');
      const existing = input.existingOrderId
        ? orders.find((o) => o.id === input.existingOrderId)
        : undefined;
      const orderId = existing ? existing.id : cleanId('ord');
      const orderNumber =
        existing?.orderNumber ||
        `POS-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(
          orders.length + 1
        ).padStart(3, '0')}`;

      const cleanItems = input.items.map((it) => ({
        ...it,
        ...(input.sendToKitchen ? { sentToKds: true, sentQty: it.qty } : {}),
      }));

      const rawManualDiscount = Math.max(0, input.discountAmount || 0);
      const memberDiscountAmount = Math.max(0, input.memberDiscountAmount || 0);
      const promoDiscountAmount = Math.max(0, input.promoDiscountAmount || 0);
      const pointsDiscountAmount = Math.max(0, input.pointsDiscountAmount || 0);

      const {
        subtotal,
        serviceChargeAmount,
        taxAmount,
        netTotal,
        cogsCost,
        appliedManualDiscount: manualDiscount,
      } = calcTotalsFromCart(
        cleanItems,
        rawManualDiscount,
        memberDiscountAmount,
        promoDiscountAmount,
        pointsDiscountAmount
      );

      const paidAmount = existing?.paidAmount || 0;
      const dueAmount = Math.max(0, netTotal - paidAmount);
      const nextStatus: Order['status'] = input.sendToKitchen
        ? 'sent'
        : existing?.status === 'sent'
        ? 'sent'
        : 'open';

      const batch = writeBatch(db);
      const orderRef = doc(db, 'orders', orderId);

      if (existing) {
        const updatePayload = stripUndefinedDeep({
          orderType: input.orderType,
          tableId: input.tableId,
          tableName: input.tableName?.slice(0, 80),
          guestCount: input.guestCount,
          memberId: input.member?.id,
          memberName: input.member?.name,
          memberTier: input.member?.tier,
          customerName: input.customerName?.slice(0, 120),
          customerPhone: input.customerPhone?.slice(0, 40),
          items: cleanItems,
          currency: settings.baseCurrency,
          subtotal,
          discountAmount: manualDiscount,
          memberDiscountAmount,
          promoId: input.promoId,
          promoName: input.promoName,
          promoCode: input.promoCode,
          promoDiscountAmount,
          pointsRedeemed: input.pointsRedeemed || 0,
          pointsDiscountAmount,
          serviceChargeAmount,
          taxAmount,
          netTotal,
          paidAmount,
          dueAmount,
          cogsCost,
          status: nextStatus,
          note: input.note?.slice(0, 300),
          isHeld: Boolean(input.isHeld),
          ...(input.isHeld ? { heldAtMs: Date.now() } : {}),
          updatedAt: serverTimestamp(),
        });
        batch.update(orderRef, updatePayload);
      } else {
        const createPayload = stripUndefinedDeep({
          orderNumber,
          branchId: input.branchId,
          source: 'pos',
          orderType: input.orderType,
          tableId: input.tableId,
          tableName: input.tableName?.slice(0, 60),
          guestCount: input.guestCount,
          memberId: input.member?.id,
          memberName: input.member?.name,
          memberTier: input.member?.tier,
          customerName: input.customerName?.slice(0, 120),
          customerPhone: input.customerPhone?.slice(0, 40),
          items: cleanItems,
          currency: settings.baseCurrency,
          exchangeRatesSnapshot: settings.exchangeRates || DEFAULT_EXCHANGE_RATES,
          subtotal,
          discountAmount: manualDiscount,
          memberDiscountAmount,
          promoId: input.promoId,
          promoName: input.promoName,
          promoCode: input.promoCode,
          promoDiscountAmount,
          pointsRedeemed: input.pointsRedeemed || 0,
          pointsDiscountAmount,
          serviceChargeAmount,
          taxAmount,
          netTotal,
          paidAmount,
          dueAmount,
          cogsCost,
          status: nextStatus,
          paymentStatus: 'unpaid',
          note: input.note?.slice(0, 300),
          isHeld: Boolean(input.isHeld),
          ...(input.isHeld ? { heldAtMs: Date.now() } : {}),
          openedAtMs: Date.now(),
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(orderRef, createPayload);
      }

      if (!input.skipTableSync && input.orderType === 'dine_in' && input.tableId) {
        const tbl = tables.find((t) => t.id === input.tableId);
        if (tbl) {
          const nextTableStatus: TableStatus =
            tbl.status === 'billing' ? 'billing' : 'occupied';
          batch.update(
            doc(db, 'tables', tbl.id),
            stripUndefinedDeep({
              status: nextTableStatus,
              currentOrderId: orderId,
              actualGuests: input.guestCount ?? tbl.actualGuests ?? 1,
              occupiedAtMs: tbl.occupiedAtMs || Date.now(),
              updatedAt: serverTimestamp(),
            })
          );
          batch.update(doc(db, 'publicTables', tbl.id), {
            status: nextTableStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (input.sendToKitchen) {
        // Compute delta items to send to KDS per station
        const prevQtyByLine = new Map<string, number>();
        if (existing) {
          for (const prevLine of existing.items || []) {
            prevQtyByLine.set(
              prevLine.lineId,
              prevLine.sentQty ?? (prevLine.sentToKds ? prevLine.qty : 0)
            );
          }
        }
        const byStation = new Map<StationType, OrderItem[]>();
        for (const it of input.items) {
          if (it.voided || it.qty <= 0) continue;
          const alreadySent = prevQtyByLine.get(it.lineId) ?? (it.sentQty ?? (it.sentToKds ? it.qty : 0));
          const delta = it.qty - alreadySent;
          if (delta > 0) {
            const st = it.station || 'bar';
            const list = byStation.get(st) || [];
            list.push({ ...it, qty: delta, lineTotal: Math.round((it.lineTotal / it.qty) * delta) });
            byStation.set(st, list);
          }
        }

        const tableLabel =
          input.orderType === 'dine_in'
            ? input.tableName || 'Table'
            : input.orderType === 'delivery'
            ? 'Delivery'
            : 'Takeaway';

        let stIdx = 0;
        for (const [station, stationItems] of byStation.entries()) {
          stIdx++;
          const ticketId = cleanId('kds');
          batch.set(
            doc(db, 'kitchenTickets', ticketId),
            stripUndefinedDeep({
              ticketNumber: `${orderNumber}-${station.slice(0, 1).toUpperCase()}${stIdx}`,
              branchId: input.branchId,
              orderId,
              orderNumber,
              source: 'pos',
              orderType: input.orderType,
              tableName: tableLabel.slice(0, 80),
              customerName: input.customerName?.slice(0, 120),
              customerPhone: input.customerPhone?.slice(0, 40),
              station,
              items: stationItems,
              status: 'pending',
              printed: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `orders/${orderId}`
        );
      }
      return orderId;
    },
    [firebaseUser, orders, settings.baseCurrency, settings.exchangeRates, tables, calcTotalsFromCart]
  );

  const deductStockForOrder = useCallback(
    async (order: Order) => {
      if (!firebaseUser || order.stockDeducted) return;
      const batch = writeBatch(db);
      let hasChanges = false;
      const todayStr = new Date().toISOString().slice(0, 10);

      for (const item of order.items || []) {
        if (item.voided || item.qty <= 0) continue;
        const guide = recipes.find((r) => r.productId === item.productId);
        if (!guide) continue;
        for (const line of guide.ingredients || []) {
          if (!line.ingredientId) continue;
          const ing = ingredients.find((i) => i.id === line.ingredientId);
          if (!ing) continue;
          const delta = Math.round(line.qty * item.qty * 100) / 100;
          if (delta <= 0) continue;
          const curQty = ing.branchStocks?.[order.branchId] ?? 0;
          const nextQty = Math.max(0, Math.round((curQty - delta) * 100) / 100);
          const nextStocks = { ...(ing.branchStocks || {}), [order.branchId]: nextQty };
          const nextStatus: Ingredient['kitchenStatus'] =
            nextQty <= 0 ? 'out' : ing.minStock > 0 && nextQty <= ing.minStock ? 'low' : ing.kitchenStatus;
          batch.update(doc(db, 'ingredients', ing.id), {
            branchStocks: nextStocks,
            kitchenStatus: nextStatus,
            updatedAt: serverTimestamp(),
          });
          const txId = cleanId('stx');
          batch.set(
            doc(db, 'stockTransactions', txId),
            stripUndefinedDeep({
              branchId: order.branchId,
              ingredientId: ing.id,
              ingredientName: ing.nameLo || ing.name,
              category: ing.category,
              type: 'out',
              source: 'sale',
              qtyDelta: -delta,
              qtyAfter: nextQty,
              unit: ing.baseUnit,
              unitCost: ing.wacCostPerBaseUnit || 0,
              totalCost: Math.round(delta * (ing.wacCostPerBaseUnit || 0)),
              txDate: todayStr,
              orderId: order.id,
              orderNumber: order.orderNumber,
              note: `Auto deduct (${order.orderNumber})`,
              createdByUid: firebaseUser.uid,
              createdAt: serverTimestamp(),
            })
          );
          hasChanges = true;
        }
      }

      if (hasChanges) {
        batch.update(doc(db, 'orders', order.id), {
          stockDeducted: true,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      }
    },
    [firebaseUser, recipes, ingredients]
  );

  const completeOrderPayment = useCallback(
    async (input: CompleteOrderPaymentInput) => {
      if (!firebaseUser) throw new Error('Not signed in');
      let order = orders.find((o) => o.id === input.orderId);
      if (!order || input.forceRefresh) {
        const snap = await getDoc(doc(db, 'orders', input.orderId));
        if (snap.exists()) {
          order = { ...(snap.data() as Omit<Order, 'id'>), id: snap.id };
        }
      }
      if (!order) throw new Error('Order not found');

      const allOrderIds = [order.id, ...(input.extraOrderIdsToPay || [])];
      const extraOrders = (input.extraOrderIdsToPay || [])
        .map((id) => orders.find((o) => o.id === id))
        .filter((o): o is Order => Boolean(o));

      const combinedDueBase =
        (order.dueAmount ?? order.netTotal) +
        extraOrders.reduce((s, eo) => s + (eo.dueAmount ?? eo.netTotal), 0);

      const rates = settings.exchangeRates || DEFAULT_EXCHANGE_RATES;
      const exRate = rates[input.currency] || 1;
      const paidBaseRaw = convertToBase(input.amountPaid, input.currency, rates, settings.baseCurrency);
      const paidBase = Math.round(Math.min(combinedDueBase, paidBaseRaw));
      const changeAmount =
        input.cashTendered && input.cashTendered > input.amountPaid
          ? Math.round((input.cashTendered - input.amountPaid) * 100) / 100
          : 0;

      const batch = writeBatch(db);
      const paymentStatus: Order['paymentStatus'] = input.isCredit
        ? 'credit'
        : paidBase + 1 >= combinedDueBase
        ? 'paid'
        : 'partial';
      const orderStatus: Order['status'] =
        paymentStatus === 'paid' || input.isCredit ? 'completed' : order.status;

      const loyalty = settings.loyaltyConfig || DEFAULT_LOYALTY_CONFIG;
      const targetMember = input.member || (order.memberId ? members.find((m) => m.id === order.memberId) : undefined);
      const ptsRedeemed = Math.max(0, input.pointsRedeemed || 0);
      const earnedPts =
        targetMember && !input.isCredit && paymentStatus === 'paid'
          ? calculatePointsEarned(order.netTotal, targetMember.tier, loyalty)
          : 0;

      const paidForTableNames =
        extraOrders.length > 0
          ? [order.tableName, ...extraOrders.map((e) => e.tableName)].filter(Boolean).join(' + ')
          : undefined;

      batch.update(
        doc(db, 'orders', order.id),
        stripUndefinedDeep({
          memberId: targetMember?.id,
          memberName: targetMember?.name,
          memberTier: targetMember?.tier,
          customerName: input.customerName || targetMember?.name || order.customerName,
          customerPhone: input.customerPhone || targetMember?.phone || order.customerPhone,
          memberDiscountAmount: input.memberDiscountAmount ?? order.memberDiscountAmount,
          promoId: input.promoId ?? order.promoId,
          promoName: input.promoName ?? order.promoName,
          promoCode: input.promoCode ?? order.promoCode,
          promoDiscountAmount: input.promoDiscountAmount ?? order.promoDiscountAmount,
          pointsRedeemed: ptsRedeemed,
          pointsDiscountAmount: input.pointsDiscountAmount ?? order.pointsDiscountAmount,
          pointsEarned: earnedPts,
          paidAmount: Math.round((order.paidAmount || 0) + Math.min(order.dueAmount ?? order.netTotal, paidBase)),
          dueAmount: input.isCredit
            ? Math.max(0, (order.dueAmount ?? order.netTotal) - paidBase)
            : Math.max(0, (order.dueAmount ?? order.netTotal) - paidBase),
          status: orderStatus,
          paymentStatus,
          isCredit: Boolean(input.isCredit),
          creditDueDate: input.creditDueDate,
          creditNote: input.creditNote,
          isHeld: false,
          paidForTableNames,
          updatedAt: serverTimestamp(),
        })
      );

      for (const eo of extraOrders) {
        batch.update(
          doc(db, 'orders', eo.id),
          stripUndefinedDeep({
            paidAmount: eo.netTotal,
            dueAmount: 0,
            status: 'completed',
            paymentStatus: 'paid',
            isHeld: false,
            updatedAt: serverTimestamp(),
          })
        );
      }

      // Create payment record & update account balance if amountPaid > 0
      if (input.amountPaid > 0 && input.accountId) {
        const payId = cleanId('pay');
        batch.set(
          doc(db, 'payments', payId),
          stripUndefinedDeep({
            branchId: order.branchId,
            orderId: order.id,
            orderNumber: order.orderNumber,
            accountId: input.accountId,
            method: input.method,
            currency: input.currency,
            amount: input.amountPaid,
            exchangeRate: exRate,
            baseAmount: Math.round(paidBaseRaw),
            cashTendered: input.cashTendered,
            changeAmount,
            reference: input.reference,
            status: 'verified',
            createdByUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );

        const acc = accounts.find((a) => a.id === input.accountId);
        if (acc) {
          const deltaInAccCurr =
            acc.currency === input.currency
              ? input.amountPaid
              : convertToBase(input.amountPaid, input.currency, rates, acc.currency);
          batch.update(doc(db, 'accounts', acc.id), {
            balance: Math.round((acc.balance + deltaInAccCurr) * 100) / 100,
            updatedAt: serverTimestamp(),
          });

          if (input.method === 'cash') {
            const openShift = cashShifts.find(
              (s) => s.branchId === order!.branchId && s.status === 'open'
            );
            if (openShift) {
              batch.update(doc(db, 'cashShifts', openShift.id), {
                expectedCash: Math.round(openShift.expectedCash + paidBaseRaw),
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
      }

      // Free tables if completed/credit
      if (orderStatus === 'completed') {
        const tableIdsToClean = [
          order.tableId,
          ...extraOrders.map((e) => e.tableId),
        ].filter((tid): tid is string => Boolean(tid));
        for (const tid of tableIdsToClean) {
          batch.update(doc(db, 'tables', tid), {
            status: 'cleaning',
            currentOrderId: '',
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'publicTables', tid), {
            status: 'cleaning',
            updatedAt: serverTimestamp(),
          });
        }

        // Complete linked reservations & publicTableSlots
        const linkedRes = reservations.filter((r) =>
          allOrderIds.includes(r.linkedOrderId || '')
        );
        for (const r of linkedRes) {
          batch.update(doc(db, 'tableReservations', r.id), {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'publicTableSlots', r.id), {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
        }

        // Update linked onlineOrders if any
        const linkedOnline = onlineOrders.filter((oo) => oo.linkedOrderId === order!.id);
        for (const oo of linkedOnline) {
          batch.update(doc(db, 'onlineOrders', oo.id), {
            paymentStatus: 'verified',
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
        }

        // Increment promo usageCount if promo applied
        if (input.promoId || order.promoId) {
          const pId = input.promoId || order.promoId!;
          const promoObj = promotions.find((p) => p.id === pId);
          if (promoObj) {
            batch.update(doc(db, 'promotions', pId), {
              usageCount: (promoObj.usageCount || 0) + 1,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      // Loyalty points update
      if (targetMember && orderStatus === 'completed') {
        let nextPts = Math.max(0, (targetMember.points || 0) - ptsRedeemed + earnedPts);
        const nextLifetime = (targetMember.lifetimePoints || 0) + earnedPts;
        const nextTier = computeTierFromLifetimePoints(nextLifetime, loyalty);
        batch.update(doc(db, 'members', targetMember.id), {
          points: nextPts,
          lifetimePoints: nextLifetime,
          tier: nextTier,
          totalSpent: Math.round((targetMember.totalSpent || 0) + order.netTotal),
          visitCount: (targetMember.visitCount || 0) + 1,
          lastVisitAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        });

        if (ptsRedeemed > 0) {
          batch.set(doc(db, 'pointTransactions', cleanId('ptx')), {
            branchId: order.branchId,
            memberId: targetMember.id,
            memberName: targetMember.name,
            type: 'redeem',
            pointsDelta: -ptsRedeemed,
            balanceAfter: Math.max(0, (targetMember.points || 0) - ptsRedeemed),
            orderId: order.id,
            orderNumber: order.orderNumber,
            note: `Redeemed at POS (${order.orderNumber})`,
            createdByUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
        }
        if (earnedPts > 0) {
          batch.set(doc(db, 'pointTransactions', cleanId('ptx')), {
            branchId: order.branchId,
            memberId: targetMember.id,
            memberName: targetMember.name,
            type: 'earn',
            pointsDelta: earnedPts,
            balanceAfter: nextPts,
            orderId: order.id,
            orderNumber: order.orderNumber,
            note: `Earned from ${order.orderNumber}`,
            createdByUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `orders/${order.id}`);
      }

      if (orderStatus === 'completed') {
        void deductStockForOrder(order);
        for (const eo of extraOrders) {
          void deductStockForOrder(eo);
        }
      }
      void writeAudit(
        'complete_payment',
        'order',
        order.id,
        `Payment ${order.orderNumber} (${paymentStatus}) ${paidBase}`,
        order.branchId
      );
    },
    [
      firebaseUser,
      orders,
      settings,
      members,
      accounts,
      cashShifts,
      reservations,
      onlineOrders,
      promotions,
      deductStockForOrder,
      writeAudit,
    ]
  );

  const recordCreditRepayment = useCallback(
    async (input: CreditRepaymentInput) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const order = orders.find((o) => o.id === input.orderId);
      if (!order) throw new Error('Order not found');

      const rates = settings.exchangeRates || DEFAULT_EXCHANGE_RATES;
      const exRate = rates[input.currency] || 1;
      const paidBase = Math.round(
        convertToBase(input.amountPaid, input.currency, rates, settings.baseCurrency)
      );
      const nextPaid = Math.round((order.paidAmount || 0) + paidBase);
      const nextDue = Math.max(0, (order.dueAmount ?? order.netTotal) - paidBase);
      const nextPayStatus: Order['paymentStatus'] = nextDue <= 0 ? 'paid' : 'credit';

      const batch = writeBatch(db);
      batch.update(
        doc(db, 'orders', order.id),
        stripUndefinedDeep({
          paidAmount: nextPaid,
          dueAmount: nextDue,
          paymentStatus: nextPayStatus,
          isCredit: nextDue > 0,
          creditNote: input.note ? input.note.slice(0, 240) : order.creditNote,
          updatedAt: serverTimestamp(),
        })
      );

      batch.set(
        doc(db, 'payments', cleanId('pay')),
        stripUndefinedDeep({
          branchId: order.branchId,
          orderId: order.id,
          orderNumber: order.orderNumber,
          accountId: input.accountId,
          method: input.method,
          currency: input.currency,
          amount: input.amountPaid,
          exchangeRate: exRate,
          baseAmount: paidBase,
          cashTendered: input.cashTendered,
          changeAmount:
            input.cashTendered && input.cashTendered > input.amountPaid
              ? Math.round((input.cashTendered - input.amountPaid) * 100) / 100
              : 0,
          reference: input.reference,
          status: 'verified',
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      const acc = accounts.find((a) => a.id === input.accountId);
      if (acc) {
        const deltaAcc =
          acc.currency === input.currency
            ? input.amountPaid
            : convertToBase(input.amountPaid, input.currency, rates, acc.currency);
        batch.update(doc(db, 'accounts', acc.id), {
          balance: Math.round((acc.balance + deltaAcc) * 100) / 100,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
      }
      void writeAudit(
        'credit_repayment',
        'order',
        order.id,
        `Repayment ${order.orderNumber} +${paidBase}`,
        order.branchId
      );
    },
    [firebaseUser, orders, settings.exchangeRates, settings.baseCurrency, accounts, writeAudit]
  );

  const cancelOrder = useCallback(
    async (orderId: string, reason?: string) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const order = orders.find((o) => o.id === orderId);
      if (!order) return;
      const batch = writeBatch(db);
      batch.update(
        doc(db, 'orders', orderId),
        stripUndefinedDeep({
          status: 'cancelled',
          voidReason: reason?.slice(0, 240) || 'Cancelled',
          voidedByEmail: firebaseUser.email || undefined,
          voidedAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        })
      );
      if (order.tableId) {
        batch.update(doc(db, 'tables', order.tableId), {
          status: 'available',
          currentOrderId: '',
          actualGuests: 0,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'publicTables', order.tableId), {
          status: 'available',
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
      }
      void writeAudit('cancel_order', 'order', orderId, reason || 'Cancelled', order.branchId);
    },
    [firebaseUser, orders, writeAudit]
  );

  const voidCompletedOrder = useCallback(
    async (orderId: string, reason: string) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const order = orders.find((o) => o.id === orderId);
      if (!order) throw new Error('Order not found');

      const batch = writeBatch(db);
      batch.update(
        doc(db, 'orders', orderId),
        stripUndefinedDeep({
          status: 'cancelled',
          dueAmount: 0,
          isCredit: false,
          voidReason: reason.slice(0, 240),
          voidedByEmail: firebaseUser.email || 'staff',
          voidedAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        })
      );

      // Refund payments and adjust account balances
      const orderPayments = payments.filter((p) => p.orderId === orderId && p.status !== 'refunded');
      for (const p of orderPayments) {
        batch.update(doc(db, 'payments', p.id), {
          status: 'refunded',
          updatedAt: serverTimestamp(),
        });
        const acc = accounts.find((a) => a.id === p.accountId);
        if (acc) {
          const rates = settings.exchangeRates || DEFAULT_EXCHANGE_RATES;
          const deltaAcc =
            acc.currency === p.currency
              ? p.amount
              : convertToBase(p.amount, p.currency, rates, acc.currency);
          batch.update(doc(db, 'accounts', acc.id), {
            balance: Math.round((acc.balance - deltaAcc) * 100) / 100,
            updatedAt: serverTimestamp(),
          });
        }
      }

      // Reverse member points if any
      if (order.memberId) {
        const mem = members.find((m) => m.id === order.memberId);
        if (mem) {
          const earned = order.pointsEarned || 0;
          const redeemed = order.pointsRedeemed || 0;
          const nextPts = Math.max(0, (mem.points || 0) - earned + redeemed);
          const nextLife = Math.max(0, (mem.lifetimePoints || 0) - earned);
          batch.update(doc(db, 'members', mem.id), {
            points: nextPts,
            lifetimePoints: nextLife,
            totalSpent: Math.max(0, (mem.totalSpent || 0) - order.netTotal),
            visitCount: Math.max(0, (mem.visitCount || 0) - 1),
            updatedAt: serverTimestamp(),
          });
        }
      }

      // Reverse stock if deducted
      if (order.stockDeducted) {
        const todayStr = new Date().toISOString().slice(0, 10);
        for (const item of order.items || []) {
          if (item.voided || item.qty <= 0) continue;
          const guide = recipes.find((r) => r.productId === item.productId);
          if (!guide) continue;
          for (const line of guide.ingredients || []) {
            if (!line.ingredientId) continue;
            const ing = ingredients.find((i) => i.id === line.ingredientId);
            if (!ing) continue;
            const delta = Math.round(line.qty * item.qty * 100) / 100;
            if (delta <= 0) continue;
            const curQty = ing.branchStocks?.[order.branchId] ?? 0;
            const nextQty = Math.round((curQty + delta) * 100) / 100;
            batch.update(doc(db, 'ingredients', ing.id), {
              branchStocks: { ...(ing.branchStocks || {}), [order.branchId]: nextQty },
              updatedAt: serverTimestamp(),
            });
            batch.set(
              doc(db, 'stockTransactions', cleanId('stx')),
              stripUndefinedDeep({
                branchId: order.branchId,
                ingredientId: ing.id,
                ingredientName: ing.nameLo || ing.name,
                category: ing.category,
                type: 'in',
                source: 'void',
                qtyDelta: delta,
                qtyAfter: nextQty,
                unit: ing.baseUnit,
                txDate: todayStr,
                orderId: order.id,
                orderNumber: order.orderNumber,
                note: `Void restore (${order.orderNumber}): ${reason}`,
                createdByUid: firebaseUser.uid,
                createdAt: serverTimestamp(),
              })
            );
          }
        }
      }

      await batch.commit();
      void writeAudit('void_order', 'order', orderId, `Void ${order.orderNumber}: ${reason}`, order.branchId);
    },
    [firebaseUser, orders, payments, accounts, settings.exchangeRates, members, recipes, ingredients, writeAudit]
  );

  const moveOrderTable = useCallback(
    async (orderId: string, targetTableId: string) => {
      const order = orders.find((o) => o.id === orderId);
      const target = tables.find((t) => t.id === targetTableId);
      if (!order || !target) return;
      const batch = writeBatch(db);
      const targetLabel = `${target.code} · ${target.nameLo || target.name}`.slice(0, 80);

      if (order.tableId && order.tableId !== target.id) {
        batch.update(doc(db, 'tables', order.tableId), {
          status: 'available',
          currentOrderId: '',
          actualGuests: 0,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'publicTables', order.tableId), {
          status: 'available',
          updatedAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, 'tables', target.id), {
        status: 'occupied',
        currentOrderId: order.id,
        actualGuests: order.guestCount || target.actualGuests || 1,
        occupiedAtMs: target.occupiedAtMs || Date.now(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'publicTables', target.id), {
        status: 'occupied',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'orders', order.id), {
        tableId: target.id,
        tableName: targetLabel,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    },
    [orders, tables]
  );

  const mergeOrderTables = useCallback(
    async (sourceOrderId: string, targetOrderId: string) => {
      const src = orders.find((o) => o.id === sourceOrderId);
      const tgt = orders.find((o) => o.id === targetOrderId);
      if (!src || !tgt || src.id === tgt.id) return;

      const mergedItems = [...(tgt.items || []), ...(src.items || [])];
      const manualDisc = (tgt.discountAmount || 0) + (src.discountAmount || 0);
      const memDisc = (tgt.memberDiscountAmount || 0) + (src.memberDiscountAmount || 0);
      const promoDisc = (tgt.promoDiscountAmount || 0) + (src.promoDiscountAmount || 0);
      const ptsDisc = (tgt.pointsDiscountAmount || 0) + (src.pointsDiscountAmount || 0);

      const { subtotal, serviceChargeAmount, taxAmount, netTotal, cogsCost } = calcTotalsFromCart(
        mergedItems,
        manualDisc,
        memDisc,
        promoDisc,
        ptsDisc
      );

      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', tgt.id), {
        items: mergedItems,
        guestCount: (tgt.guestCount || 0) + (src.guestCount || 0),
        subtotal,
        discountAmount: manualDisc,
        memberDiscountAmount: memDisc,
        promoDiscountAmount: promoDisc,
        pointsDiscountAmount: ptsDisc,
        serviceChargeAmount,
        taxAmount,
        netTotal,
        dueAmount: Math.max(0, netTotal - (tgt.paidAmount || 0)),
        cogsCost,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'orders', src.id), {
        status: 'cancelled',
        voidReason: `Merged into ${tgt.orderNumber}`,
        updatedAt: serverTimestamp(),
      });
      if (src.tableId) {
        batch.update(doc(db, 'tables', src.tableId), {
          status: 'available',
          currentOrderId: '',
          actualGuests: 0,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'publicTables', src.tableId), {
          status: 'available',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    },
    [orders, calcTotalsFromCart]
  );

  const splitOrderToTable = useCallback(
    async (
      sourceOrderId: string,
      splitItems: Array<{ lineId: string; qty: number }>,
      targetTableId: string
    ): Promise<string> => {
      if (!firebaseUser) throw new Error('Not signed in');
      const src = orders.find((o) => o.id === sourceOrderId);
      const targetTbl = tables.find((t) => t.id === targetTableId);
      if (!src || !targetTbl) return sourceOrderId;

      const splitMap = new Map(splitItems.map((s) => [s.lineId, s.qty]));
      const remainingItems: OrderItem[] = [];
      const movedItems: OrderItem[] = [];

      for (const item of src.items || []) {
        const moveQty = Math.min(item.qty, splitMap.get(item.lineId) || 0);
        if (moveQty <= 0) {
          remainingItems.push(item);
        } else if (moveQty >= item.qty) {
          movedItems.push(item);
        } else {
          const perUnit = item.lineTotal / item.qty;
          remainingItems.push({
            ...item,
            qty: item.qty - moveQty,
            lineTotal: Math.round(perUnit * (item.qty - moveQty)),
          });
          movedItems.push({
            ...item,
            lineId: `${item.lineId}_sp_${Date.now().toString(36)}`,
            qty: moveQty,
            lineTotal: Math.round(perUnit * moveQty),
          });
        }
      }

      if (movedItems.length === 0) return sourceOrderId;
      if (remainingItems.length === 0) {
        await moveOrderTable(sourceOrderId, targetTableId);
        return sourceOrderId;
      }

      const newOrderId = cleanId('ord');
      const newOrderNumber = `${src.orderNumber}-S`;
      const targetLabel = `${targetTbl.code} · ${targetTbl.nameLo || targetTbl.name}`.slice(0, 80);

      const srcTotals = calcTotalsFromCart(
        remainingItems,
        src.discountAmount || 0,
        src.memberDiscountAmount || 0,
        src.promoDiscountAmount || 0,
        src.pointsDiscountAmount || 0
      );
      const newTotals = calcTotalsFromCart(movedItems, 0, 0, 0, 0);

      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', src.id), {
        items: remainingItems,
        subtotal: srcTotals.subtotal,
        serviceChargeAmount: srcTotals.serviceChargeAmount,
        taxAmount: srcTotals.taxAmount,
        netTotal: srcTotals.netTotal,
        cogsCost: srcTotals.cogsCost,
        discountAmount: srcTotals.appliedManualDiscount,
        dueAmount: Math.max(0, srcTotals.netTotal - (src.paidAmount || 0)),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'orders', newOrderId),
        stripUndefinedDeep({
          orderNumber: newOrderNumber,
          branchId: src.branchId,
          source: 'pos',
          orderType: 'dine_in',
          tableId: targetTbl.id,
          tableName: targetLabel.slice(0, 60),
          guestCount: 1,
          items: movedItems,
          currency: settings.baseCurrency,
          exchangeRatesSnapshot: settings.exchangeRates || DEFAULT_EXCHANGE_RATES,
          subtotal: newTotals.subtotal,
          serviceChargeAmount: newTotals.serviceChargeAmount,
          taxAmount: newTotals.taxAmount,
          netTotal: newTotals.netTotal,
          cogsCost: newTotals.cogsCost,
          discountAmount: 0,
          paidAmount: 0,
          dueAmount: newTotals.netTotal,
          status: src.status === 'sent' ? 'sent' : 'open',
          paymentStatus: 'unpaid',
          openedAtMs: Date.now(),
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.update(doc(db, 'tables', targetTbl.id), {
        status: 'occupied',
        currentOrderId: newOrderId,
        actualGuests: 1,
        occupiedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'publicTables', targetTbl.id), {
        status: 'occupied',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return newOrderId;
    },
    [firebaseUser, orders, tables, calcTotalsFromCart, settings.baseCurrency, settings.exchangeRates, moveOrderTable]
  );

  const updateCreditOrderInfo = useCallback(
    async (
      orderId: string,
      patch: {
        customerName?: string;
        customerPhone?: string;
        creditDueDate?: string;
        creditNote?: string;
        note?: string;
      }
    ) => {
      await updateDoc(
        doc(db, 'orders', orderId),
        stripUndefinedDeep({
          ...patch,
          updatedAt: serverTimestamp(),
        })
      );
    },
    []
  );

  // Public Online Ordering
  const submitPublicOnlineOrder = useCallback(
    async (input: SubmitPublicOnlineOrderInput): Promise<OnlineOrder> => {
      const id = cleanId('onl');
      const orderNumber = `ONL-${String(Date.now()).slice(-6)}`;
      const computedSubtotal = Math.round(
        input.subtotal ??
          input.items.reduce((sum, it) => sum + (Number(it.lineTotal) || 0), 0)
      );
      const promoDisc = Math.max(0, Math.round(input.promoDiscountAmount || 0));
      const computedNetTotal = Math.max(
        0,
        Math.round(input.netTotal ?? computedSubtotal - promoDisc)
      );
      const payload = stripUndefinedDeep({
        orderNumber,
        branchId: input.branchId,
        orderType: input.orderType,
        customerName: input.customerName.trim().slice(0, 120),
        customerPhone: input.customerPhone.trim().slice(0, 40),
        deliveryAddress: input.deliveryAddress?.trim().slice(0, 240) || undefined,
        note: input.note?.trim().slice(0, 300) || undefined,
        items: input.items,
        currency: input.currency || settings.baseCurrency,
        exchangeRatesSnapshot: settings.exchangeRates || DEFAULT_EXCHANGE_RATES,
        subtotal: computedSubtotal,
        promoCode: input.promoCode?.trim().slice(0, 40) || undefined,
        promoName: input.promoName?.trim().slice(0, 120) || undefined,
        promoDiscountAmount: promoDisc > 0 ? promoDisc : undefined,
        netTotal: computedNetTotal,
        paymentMethod: input.paymentMethod,
        paymentReference: input.paymentReference?.trim().slice(0, 120) || undefined,
        paymentStatus:
          input.paymentMethod === 'cash' ? 'unpaid' : 'pending_verification',
        status: 'received',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'onlineOrders', id), payload);
      return {
        ...(payload as unknown as OnlineOrder),
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    },
    [settings.exchangeRates, settings.baseCurrency]
  );

  const updateOnlineOrderStatus = useCallback(
    async (
      onlineOrderId: string,
      status: OnlineOrder['status'],
      paymentStatus?: OnlineOrder['paymentStatus'],
      linkedOrderId?: string,
      flags?: { posOpened?: boolean; handedOver?: boolean; billingStarted?: boolean }
    ): Promise<string | undefined> => {
      const online = onlineOrders.find((o) => o.id === onlineOrderId);
      if (!online) return linkedOrderId;

      let resolvedLinkedId = linkedOrderId || online.linkedOrderId;
      const batch = writeBatch(db);

      // Ensure a POS Order exists when confirming/opening in POS
      if (!resolvedLinkedId && firebaseUser && status !== 'cancelled' && status !== 'received') {
        resolvedLinkedId = cleanId('ord');
        const { subtotal, serviceChargeAmount, taxAmount, netTotal, cogsCost } = calcTotalsFromCart(
          online.items || [],
          0,
          0,
          online.promoDiscountAmount || 0,
          0
        );
        batch.set(
          doc(db, 'orders', resolvedLinkedId),
          stripUndefinedDeep({
            orderNumber: online.orderNumber,
            branchId: online.branchId,
            source: 'online',
            orderType: online.orderType === 'delivery' ? 'delivery' : 'takeaway',
            customerName: online.customerName,
            customerPhone: online.customerPhone,
            deliveryAddress: online.deliveryAddress,
            items: online.items.map((it) => ({ ...it, sentToKds: true, sentQty: it.qty })),
            currency: settings.baseCurrency,
            exchangeRatesSnapshot: online.exchangeRatesSnapshot || DEFAULT_EXCHANGE_RATES,
            subtotal,
            discountAmount: 0,
            promoCode: online.promoCode,
            promoName: online.promoName,
            promoDiscountAmount: online.promoDiscountAmount || 0,
            serviceChargeAmount,
            taxAmount,
            netTotal: online.netTotal || netTotal,
            paidAmount: 0,
            dueAmount: online.netTotal || netTotal,
            cogsCost,
            status: status === 'completed' ? 'completed' : 'sent',
            paymentStatus:
              (paymentStatus || online.paymentStatus) === 'verified' ? 'paid' : 'unpaid',
            note: online.note,
            openedAtMs: Date.now(),
            createdByUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );

        // Create KDS tickets per station
        const byStation = new Map<StationType, OrderItem[]>();
        for (const it of online.items || []) {
          const st = it.station || 'bar';
          const arr = byStation.get(st) || [];
          arr.push(it);
          byStation.set(st, arr);
        }
        for (const [station, stationItems] of byStation.entries()) {
          batch.set(
            doc(db, 'kitchenTickets', cleanId('kds')),
            stripUndefinedDeep({
              ticketNumber: `${online.orderNumber}-${station.slice(0, 1).toUpperCase()}`,
              branchId: online.branchId,
              orderId: resolvedLinkedId,
              orderNumber: online.orderNumber,
              source: 'online',
              orderType: online.orderType,
              tableName: online.orderType === 'delivery' ? 'Delivery' : 'Pickup',
              customerName: online.customerName,
              customerPhone: online.customerPhone,
              station,
              items: stationItems,
              status: 'pending',
              printed: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      }

      const nextPaymentStatus =
        paymentStatus || (status === 'completed' ? 'verified' : online.paymentStatus);

      batch.update(
        doc(db, 'onlineOrders', onlineOrderId),
        stripUndefinedDeep({
          status,
          paymentStatus: nextPaymentStatus,
          ...(resolvedLinkedId ? { linkedOrderId: resolvedLinkedId } : {}),
          ...(flags?.posOpened !== undefined ? { posOpened: flags.posOpened } : {}),
          ...(flags?.handedOver !== undefined ? { handedOver: flags.handedOver } : {}),
          ...(flags?.billingStarted !== undefined ? { billingStarted: flags.billingStarted } : {}),
          updatedAt: serverTimestamp(),
        })
      );

      await batch.commit();
      return resolvedLinkedId;
    },
    [onlineOrders, firebaseUser, calcTotalsFromCart, settings.baseCurrency]
  );

  const updateKitchenTicketStatus = useCallback(
    async (ticketId: string, status: KitchenTicket['status']) => {
      await updateDoc(doc(db, 'kitchenTickets', ticketId), {
        status,
        updatedAt: serverTimestamp(),
      });
    },
    []
  );

  // Tables & Reservations
  const saveTable = useCallback(
    async (
      input: Partial<DiningTable> & {
        branchId: string;
        code: string;
        name: string;
        zone: string;
        seats: number;
      }
    ): Promise<string> => {
      const id = input.id || cleanId('tbl');
      const existing = input.id ? tables.find((t) => t.id === input.id) : undefined;
      const batch = writeBatch(db);
      const baseData = {
        branchId: input.branchId,
        code: input.code.trim().slice(0, 20),
        name: input.name.trim().slice(0, 60),
        nameLo: input.nameLo?.trim().slice(0, 60) || input.name.trim().slice(0, 60),
        zone: input.zone.trim().slice(0, 60),
        zoneLo: input.zoneLo?.trim().slice(0, 60) || input.zone.trim().slice(0, 60),
        seats: Math.max(1, Math.min(40, Math.round(input.seats))),
        status: input.status || existing?.status || 'available',
      };

      if (existing) {
        batch.update(
          doc(db, 'tables', id),
          stripUndefinedDeep({
            ...baseData,
            updatedAt: serverTimestamp(),
          })
        );
        batch.update(
          doc(db, 'publicTables', id),
          stripUndefinedDeep({
            ...baseData,
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        batch.set(
          doc(db, 'tables', id),
          stripUndefinedDeep({
            ...baseData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        batch.set(
          doc(db, 'publicTables', id),
          stripUndefinedDeep({
            ...baseData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
      await batch.commit();
      return id;
    },
    [tables]
  );

  const deleteTable = useCallback(async (tableId: string) => {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'tables', tableId));
    batch.delete(doc(db, 'publicTables', tableId));
    await batch.commit();
  }, []);

  const updateTableStatus = useCallback(async (tableId: string, status: TableStatus) => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tables', tableId), {
      status,
      ...(status === 'available' ? { currentOrderId: '', actualGuests: 0 } : {}),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'publicTables', tableId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  }, []);

  const updateTableGuests = useCallback(async (tableId: string, actualGuests: number) => {
    await updateDoc(doc(db, 'tables', tableId), {
      actualGuests: Math.max(0, Math.min(100, Math.round(actualGuests))),
      updatedAt: serverTimestamp(),
    });
  }, []);

  const createReservationInternal = useCallback(
    async (
      input: CreateReservationInput,
      status: ReservationStatus
    ): Promise<TableReservation> => {
      const id = cleanId('res');
      const reservationNumber = `RES-${String(Date.now()).slice(-6)}`;
      const batch = writeBatch(db);

      const resDoc = stripUndefinedDeep({
        reservationNumber,
        branchId: input.branchId,
        tableId: input.tableId,
        tableCode: input.tableCode.slice(0, 20),
        tableName: input.tableName.slice(0, 60),
        zone: input.zone.slice(0, 60),
        guestName: input.guestName.trim().slice(0, 120),
        guestPhone: input.guestPhone.trim().slice(0, 40),
        date: input.date.slice(0, 20),
        time: input.time.slice(0, 20),
        guests: Math.max(1, Math.min(40, Math.round(input.guests))),
        note: input.note?.trim().slice(0, 300) || undefined,
        preOrderItems:
          input.preOrderItems && input.preOrderItems.length > 0
            ? input.preOrderItems
            : undefined,
        preOrderTotal:
          input.preOrderTotal && input.preOrderTotal > 0
            ? Math.round(input.preOrderTotal)
            : undefined,
        status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const slotDoc = {
        branchId: input.branchId,
        tableId: input.tableId,
        date: input.date.slice(0, 20),
        time: input.time.slice(0, 20),
        guests: Math.max(1, Math.min(40, Math.round(input.guests))),
        status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      batch.set(doc(db, 'tableReservations', id), resDoc);
      batch.set(doc(db, 'publicTableSlots', id), slotDoc);
      await batch.commit();

      return {
        ...(resDoc as unknown as TableReservation),
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    },
    []
  );

  const createPublicReservation = useCallback(
    (input: CreateReservationInput) => createReservationInternal(input, 'pending'),
    [createReservationInternal]
  );

  const createStaffReservation = useCallback(
    (input: CreateReservationInput & { status?: ReservationStatus }) =>
      createReservationInternal(input, input.status || 'confirmed'),
    [createReservationInternal]
  );

  const prepareReservationOrder = useCallback(
    async (reservationId: string): Promise<string> => {
      if (!firebaseUser) throw new Error('Not signed in');
      const res = reservations.find((r) => r.id === reservationId);
      if (!res) throw new Error('Reservation not found');
      if (res.linkedOrderId) return res.linkedOrderId;

      const orderId = cleanId('ord');
      const orderNumber = `RES-${res.reservationNumber.slice(-6)}`;
      const items = res.preOrderItems || [];
      const totals = calcTotalsFromCart(items, 0, 0, 0, 0);

      const batch = writeBatch(db);
      batch.set(
        doc(db, 'orders', orderId),
        stripUndefinedDeep({
          orderNumber,
          branchId: res.branchId,
          source: 'pos',
          orderType: 'dine_in',
          tableId: res.tableId,
          tableName: `${res.tableCode} · ${res.tableName}`.slice(0, 60),
          guestCount: res.guests,
          customerName: res.guestName,
          customerPhone: res.guestPhone,
          items,
          currency: settings.baseCurrency,
          exchangeRatesSnapshot: settings.exchangeRates || DEFAULT_EXCHANGE_RATES,
          ...totals,
          discountAmount: 0,
          paidAmount: 0,
          dueAmount: totals.netTotal,
          status: 'open',
          paymentStatus: 'unpaid',
          note: res.note,
          openedAtMs: Date.now(),
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.update(doc(db, 'tableReservations', res.id), {
        linkedOrderId: orderId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return orderId;
    },
    [firebaseUser, reservations, calcTotalsFromCart, settings.baseCurrency, settings.exchangeRates]
  );

  const fireReservationPreOrderToKitchen = useCallback(
    async (reservationId: string): Promise<string> => {
      const orderId = await prepareReservationOrder(reservationId);
      const res = reservations.find((r) => r.id === reservationId);
      const items = res?.preOrderItems || [];
      if (res && items.length > 0) {
        const batch = writeBatch(db);
        const byStation = new Map<StationType, OrderItem[]>();
        for (const it of items) {
          const st = it.station || 'bar';
          const arr = byStation.get(st) || [];
          arr.push(it);
          byStation.set(st, arr);
        }
        for (const [station, stItems] of byStation.entries()) {
          batch.set(
            doc(db, 'kitchenTickets', cleanId('kds')),
            stripUndefinedDeep({
              ticketNumber: `${res.reservationNumber}-${station.slice(0, 1).toUpperCase()}`,
              branchId: res.branchId,
              orderId,
              orderNumber: res.reservationNumber,
              source: 'pos',
              orderType: 'dine_in',
              tableName: `${res.tableCode} · ${res.tableName}`.slice(0, 80),
              customerName: res.guestName,
              customerPhone: res.guestPhone,
              station,
              items: stItems,
              status: 'pending',
              printed: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
        batch.update(doc(db, 'orders', orderId), {
          items: items.map((i) => ({ ...i, sentToKds: true, sentQty: i.qty })),
          status: 'sent',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      }
      return orderId;
    },
    [prepareReservationOrder, reservations]
  );

  const updateReservationStatus = useCallback(
    async (
      reservationId: string,
      status: ReservationStatus,
      explicitLinkedOrderId?: string
    ): Promise<string | undefined> => {
      const res = reservations.find((r) => r.id === reservationId);
      if (!res) return explicitLinkedOrderId;

      let linkedOrderId = explicitLinkedOrderId || res.linkedOrderId;
      if (
        (status === 'confirmed' || status === 'seated') &&
        !linkedOrderId &&
        (res.preOrderItems?.length || 0) > 0 &&
        firebaseUser
      ) {
        linkedOrderId = await prepareReservationOrder(reservationId);
      }

      const batch = writeBatch(db);
      batch.update(
        doc(db, 'tableReservations', reservationId),
        stripUndefinedDeep({
          status,
          ...(linkedOrderId ? { linkedOrderId } : {}),
          updatedAt: serverTimestamp(),
        })
      );
      batch.update(doc(db, 'publicTableSlots', reservationId), {
        status,
        updatedAt: serverTimestamp(),
      });

      const tbl = tables.find((t) => t.id === res.tableId);
      if (tbl) {
        let nextTblStatus: TableStatus = tbl.status;
        if (status === 'seated') nextTblStatus = 'occupied';
        else if (status === 'confirmed' && tbl.status === 'available') nextTblStatus = 'reserved';
        else if ((status === 'cancelled' || status === 'completed') && tbl.status === 'reserved') {
          nextTblStatus = 'available';
        }
        batch.update(
          doc(db, 'tables', tbl.id),
          stripUndefinedDeep({
            status: nextTblStatus,
            ...(status === 'seated'
              ? {
                  actualGuests: res.guests,
                  occupiedAtMs: Date.now(),
                  ...(linkedOrderId ? { currentOrderId: linkedOrderId } : {}),
                }
              : {}),
            ...(status === 'confirmed'
              ? {
                  reservation: {
                    guestName: res.guestName,
                    guestPhone: res.guestPhone,
                    time: `${res.date} ${res.time}`,
                    guests: res.guests,
                    reservationId: res.id,
                  },
                }
              : {}),
            updatedAt: serverTimestamp(),
          })
        );
        batch.update(doc(db, 'publicTables', tbl.id), {
          status: nextTblStatus,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      return linkedOrderId;
    },
    [reservations, firebaseUser, prepareReservationOrder, tables]
  );

  const updateReservationDetails = useCallback(
    async (
      reservationId: string,
      patch: {
        tableId: string;
        tableCode?: string;
        tableName?: string;
        zone?: string;
        guestName: string;
        guestPhone: string;
        date: string;
        time: string;
        guests: number;
        note?: string;
      }
    ) => {
      const tbl = tables.find((t) => t.id === patch.tableId);
      const batch = writeBatch(db);
      batch.update(
        doc(db, 'tableReservations', reservationId),
        stripUndefinedDeep({
          tableId: patch.tableId,
          tableCode: patch.tableCode || tbl?.code,
          tableName:
            patch.tableName ||
            (tbl ? (language === 'lo' ? tbl.nameLo || tbl.name : tbl.name) : undefined),
          zone:
            patch.zone ||
            (tbl ? (language === 'lo' ? tbl.zoneLo || tbl.zone : tbl.zone) : undefined),
          guestName: patch.guestName,
          guestPhone: patch.guestPhone,
          date: patch.date,
          time: patch.time,
          guests: patch.guests,
          note: patch.note,
          updatedAt: serverTimestamp(),
        })
      );
      batch.update(doc(db, 'publicTableSlots', reservationId), {
        tableId: patch.tableId,
        date: patch.date,
        time: patch.time,
        guests: patch.guests,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    },
    [tables, language]
  );

  // Menu, Recipes & Inventory
  const saveCategory = useCallback(
    async (
      input: Partial<Category> & { name: string; nameLo: string; sortOrder: number; isActive: boolean }
    ): Promise<string> => {
      const id = input.id || cleanId('cat');
      const existing = input.id ? categories.find((c) => c.id === input.id) : undefined;
      const payload = stripUndefinedDeep({
        name: input.name.trim().slice(0, 80),
        nameLo: input.nameLo.trim().slice(0, 80),
        sortOrder: Number(input.sortOrder) || 0,
        isActive: Boolean(input.isActive),
      });
      try {
        if (existing) {
          await updateDoc(doc(db, 'categories', id), { ...payload, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, 'categories', id), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `categories/${id}`
        );
      }
      return id;
    },
    [categories]
  );

  const deleteCategory = useCallback(async (categoryId: string) => {
    await deleteDoc(doc(db, 'categories', categoryId));
  }, []);

  const saveModifierGroup = useCallback(
    async (
      input: Partial<ModifierGroup> & {
        name: string;
        nameLo: string;
        required: boolean;
        multiSelect: boolean;
        options: ModifierGroup['options'];
      }
    ): Promise<string> => {
      const id = input.id || cleanId('mod');
      const existing = input.id ? modifierGroups.find((m) => m.id === input.id) : undefined;
      const payload = stripUndefinedDeep({
        name: input.name.trim().slice(0, 80),
        nameLo: input.nameLo.trim().slice(0, 80),
        required: Boolean(input.required),
        multiSelect: Boolean(input.multiSelect),
        options: input.options || [],
      });
      if (existing) {
        await updateDoc(doc(db, 'modifierGroups', id), { ...payload, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'modifierGroups', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return id;
    },
    [modifierGroups]
  );

  const deleteModifierGroup = useCallback(async (groupId: string) => {
    await deleteDoc(doc(db, 'modifierGroups', groupId));
  }, []);

  const importModifierGroupsCsv = useCallback(
    async (
      groups: Array<{
        nameLo: string;
        name: string;
        required: boolean;
        multiSelect: boolean;
        options: Array<{ nameLo: string; name: string; priceDelta: number }>;
      }>,
      mode: 'add' | 'upsert'
    ): Promise<{ created: number; updated: number; skipped: number }> => {
      let created = 0;
      let updated = 0;
      let skipped = 0;

      for (const g of groups) {
        const nameLo = (g.nameLo || g.name || '').trim().slice(0, 80);
        const name = (g.name || g.nameLo || '').trim().slice(0, 80);
        if (!nameLo && !name) {
          skipped++;
          continue;
        }

        const existing = modifierGroups.find(
          (m) =>
            (nameLo && m.nameLo.trim().toLowerCase() === nameLo.toLowerCase()) ||
            (name && m.name.trim().toLowerCase() === name.toLowerCase())
        );

        if (existing && mode === 'add') {
          skipped++;
          continue;
        }

        const existingOpts = existing?.options || [];
        const stamp = Date.now();
        const cleanedOptions = (g.options || [])
          .filter((o) => o.nameLo.trim() || o.name.trim())
          .slice(0, 30)
          .map((o, idx) => {
            const optLo = (o.nameLo || o.name).trim().slice(0, 80);
            const optEn = (o.name || o.nameLo).trim().slice(0, 80);
            const matchedExistingOpt = existingOpts.find(
              (eo) =>
                eo.nameLo.trim().toLowerCase() === optLo.toLowerCase() ||
                eo.name.trim().toLowerCase() === optEn.toLowerCase()
            );
            return {
              id: matchedExistingOpt?.id || `opt_${stamp}_${created + updated}_${idx}`,
              nameLo: optLo,
              name: optEn,
              priceDelta: Math.max(0, Number(o.priceDelta) || 0),
            };
          });

        await saveModifierGroup({
          id: existing?.id,
          name,
          nameLo,
          required: Boolean(g.required),
          multiSelect: Boolean(g.multiSelect),
          options: cleanedOptions,
        });

        if (existing) {
          updated++;
        } else {
          created++;
        }
      }

      return { created, updated, skipped };
    },
    [modifierGroups, saveModifierGroup]
  );

  const saveProduct = useCallback(
    async (
      input: Partial<Product> & {
        sku: string;
        name: string;
        nameLo: string;
        categoryId: string;
        station: StationType;
        price: number;
        cost: number;
        showOnline: boolean;
        isActive: boolean;
      }
    ): Promise<string> => {
      const id = input.id || cleanId('prd');
      const existing = input.id ? products.find((p) => p.id === input.id) : undefined;
      const payload = stripUndefinedDeep({
        sku: input.sku.trim().slice(0, 40),
        name: input.name.trim().slice(0, 120),
        nameLo: input.nameLo.trim().slice(0, 120),
        description: input.description?.trim().slice(0, 300),
        descriptionLo: input.descriptionLo?.trim().slice(0, 300),
        categoryId: input.categoryId,
        station: input.station,
        price: Math.max(0, Number(input.price) || 0),
        cost: Math.max(0, Number(input.cost) || 0),
        prepMinutes: input.prepMinutes !== undefined ? Math.max(0, Number(input.prepMinutes) || 0) : undefined,
        imageUrl: input.imageUrl,
        modifierGroupIds: input.modifierGroupIds || [],
        branchOverrides: input.branchOverrides,
        showOnline: Boolean(input.showOnline),
        isActive: Boolean(input.isActive),
      });
      try {
        if (existing) {
          await updateDoc(doc(db, 'products', id), { ...payload, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, 'products', id), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `products/${id}`
        );
      }
      return id;
    },
    [products]
  );

  const deleteProduct = useCallback(async (productId: string) => {
    await deleteDoc(doc(db, 'products', productId));
  }, []);

  const autoGenerateMissingRecipes = useCallback(
    async (productIds?: string[]): Promise<number> => {
      const existingProductIds = new Set(recipes.map((r) => r.productId));
      const targets = products.filter(
        (p) =>
          !existingProductIds.has(p.id) &&
          (!productIds || productIds.length === 0 || productIds.includes(p.id))
      );
      if (targets.length === 0) return 0;

      const batch = writeBatch(db);
      for (const p of targets) {
        const recId = `rec_${p.id}`;
        const isBar = p.station === 'bar';
        const isDessert = p.station === 'dessert';
        batch.set(
          doc(db, 'recipes', recId),
          stripUndefinedDeep({
            productId: p.id,
            prepMinutes: p.prepMinutes || (isBar ? 3 : isDessert ? 4 : 8),
            servingVessel: isBar ? '16 oz Cup' : 'Serving Plate',
            servingVesselLo: isBar ? 'ຈອກ 16 oz' : 'ຈານເສີບມາດຕະຖານ',
            yieldLabel: '1 Serving',
            yieldLabelLo: '1 ທີ່',
            ingredients: [
              {
                id: 'ing_1',
                name: `${p.name} Base`,
                nameLo: `ວັດຖຸດິບຫຼັກ (${p.nameLo})`,
                qty: isBar ? 150 : 1,
                unitLabel: isBar ? 'ml' : 'portion',
                unitLabelLo: isBar ? 'ມລ' : 'ຊຸດ',
                lineCost: p.cost || 0,
              },
            ],
            steps: [
              {
                stepNo: 1,
                title: 'Prepare Ingredients',
                titleLo: 'ກຽມວັດຖຸດິບ',
                instruction: `Measure and prepare ingredients for ${p.name}.`,
                instructionLo: `ຕວງ ແລະ ກຽມວັດຖຸດິບສຳລັບ ${p.nameLo} ຕາມມາດຕະຖານ.`,
              },
              {
                stepNo: 2,
                title: 'Assemble & Serve',
                titleLo: 'ປຸງແຕ່ງ & ຈັດເສີບ',
                instruction: `Assemble cleanly and verify presentation before serving.`,
                instructionLo: `ຈັດລົງພາຊະນະໃຫ້ສວຍງາມ ກວດສອບຄຸນນະພາບກ່ອນເສີບ.`,
              },
            ],
            totalCost: p.cost || 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
      await batch.commit();
      return targets.length;
    },
    [products, recipes]
  );

  const importProductsCsv = useCallback(
    async (
      rows: Array<Record<string, unknown>>,
      mode: 'add' | 'add_only' | 'upsert'
    ): Promise<{ created: number; updated: number; skipped: number; recipesCreated: number }> => {
      let created = 0;
      let updated = 0;
      let skipped = 0;
      let recipesCreated = 0;
      const defaultCatId = categories[0]?.id || '';
      if (!defaultCatId) return { created, updated, skipped: rows.length, recipesCreated: 0 };

      const newProductIds: string[] = [];
      for (const r of rows) {
        const sku = String(r.sku ?? '').trim();
        const nameLo = String(r.nameLo ?? r.namelo ?? r.name_lo ?? r.name ?? '').trim();
        const name = String(r.name ?? nameLo).trim();
        if (!nameLo && !name) {
          skipped++;
          continue;
        }
        const existing = products.find(
          (p) =>
            (sku && p.sku.toLowerCase() === sku.toLowerCase()) ||
            p.nameLo.toLowerCase() === nameLo.toLowerCase()
        );
        if (existing && (mode === 'add_only' || mode === 'add')) {
          skipped++;
          continue;
        }
        const catStr = String(r.categoryName ?? r.category ?? r.categoryid ?? '').toLowerCase();
        const catMatch = categories.find(
          (c) =>
            c.id === r.categoryId ||
            c.id === r.categoryid ||
            c.name.toLowerCase() === catStr ||
            c.nameLo.toLowerCase() === catStr
        );
        const stRaw = String(r.station ?? 'bar').toLowerCase();
        const station: StationType =
          stRaw === 'kitchen' || stRaw === 'dessert' ? stRaw : 'bar';
        const savedId = await saveProduct({
          id: existing?.id,
          sku: sku || existing?.sku || `MN-${String(products.length + created + 1).padStart(2, '0')}`,
          name: name || nameLo,
          nameLo: nameLo || name,
          descriptionLo:
            r.descriptionLo !== undefined ? String(r.descriptionLo) : existing?.descriptionLo,
          categoryId: catMatch?.id || existing?.categoryId || defaultCatId,
          station,
          price: Math.max(0, Number(r.price ?? existing?.price ?? 0)),
          cost: Math.max(0, Number(r.cost ?? existing?.cost ?? 0)),
          prepMinutes:
            r.prepMinutes !== undefined
              ? Math.max(0, Number(r.prepMinutes) || 0)
              : existing?.prepMinutes,
          showOnline:
            r.showOnline !== undefined
              ? Boolean(r.showOnline)
              : r.showonline !== undefined
              ? String(r.showonline) !== 'false'
              : existing?.showOnline ?? true,
          isActive:
            r.isActive !== undefined
              ? Boolean(r.isActive)
              : r.isactive !== undefined
              ? String(r.isactive) !== 'false'
              : existing?.isActive ?? true,
        });
        if (existing) {
          updated++;
        } else {
          created++;
          newProductIds.push(savedId);
        }
      }
      if (newProductIds.length > 0) {
        recipesCreated = await autoGenerateMissingRecipes(newProductIds);
      }
      return { created, updated, skipped, recipesCreated };
    },
    [categories, products, saveProduct, autoGenerateMissingRecipes]
  );

  const saveRecipeGuide = useCallback(
    async (
      input: Partial<RecipeGuide> & {
        productId: string;
        prepMinutes: number;
        ingredients: RecipeGuide['ingredients'];
        steps: RecipeGuide['steps'];
        totalCost: number;
      }
    ): Promise<string> => {
      const id = input.id || `rec_${input.productId}`;
      const existing = recipes.find((r) => r.id === id || r.productId === input.productId);
      const docId = existing?.id || id;
      const payload = stripUndefinedDeep({
        productId: existing?.productId || input.productId,
        prepMinutes: Math.max(0, Number(input.prepMinutes) || 5),
        servingVessel: input.servingVessel?.trim().slice(0, 100),
        servingVesselLo: input.servingVesselLo?.trim().slice(0, 100),
        yieldLabel: input.yieldLabel?.trim().slice(0, 80),
        yieldLabelLo: input.yieldLabelLo?.trim().slice(0, 80),
        variants: input.variants,
        ingredients: input.ingredients || [],
        steps: input.steps || [],
        garnishNote: input.garnishNote?.trim().slice(0, 240),
        garnishNoteLo: input.garnishNoteLo?.trim().slice(0, 240),
        allergens: input.allergens,
        totalCost: Math.max(0, Number(input.totalCost) || 0),
        note: input.note?.trim().slice(0, 300),
      });
      if (existing) {
        await updateDoc(doc(db, 'recipes', docId), { ...payload, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'recipes', docId), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return docId;
    },
    [recipes]
  );

  const saveIngredient = useCallback(
    async (
      input: Partial<Ingredient> & {
        sku: string;
        name: string;
        nameLo: string;
        category: string;
        baseUnit: Ingredient['baseUnit'];
        purchaseUnit: Ingredient['purchaseUnit'];
        conversionFactor: number;
        minStock: number;
        wacCostPerBaseUnit: number;
        branchStocks: Record<string, number>;
        kitchenStatus: Ingredient['kitchenStatus'];
      }
    ): Promise<string> => {
      const id = input.id || cleanId('ing');
      const existing = input.id ? ingredients.find((i) => i.id === input.id) : undefined;
      const payload = stripUndefinedDeep({
        sku: input.sku.trim().slice(0, 40),
        name: input.name.trim().slice(0, 120),
        nameLo: input.nameLo.trim().slice(0, 120),
        category: input.category.trim().slice(0, 60) || 'General',
        baseUnit: input.baseUnit,
        purchaseUnit: input.purchaseUnit,
        conversionFactor: Math.max(1, Number(input.conversionFactor) || 1),
        minStock: Math.max(0, Number(input.minStock) || 0),
        wacCostPerBaseUnit: Math.max(0, Number(input.wacCostPerBaseUnit) || 0),
        branchStocks: input.branchStocks || {},
        kitchenStatus: input.kitchenStatus || 'ok',
      });
      if (existing) {
        await updateDoc(doc(db, 'ingredients', id), { ...payload, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'ingredients', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return id;
    },
    [ingredients]
  );

  const deleteIngredient = useCallback(async (ingredientId: string) => {
    await deleteDoc(doc(db, 'ingredients', ingredientId));
  }, []);

  const setIngredientKitchenStatus = useCallback(
    async (ingredientId: string, kitchenStatus: Ingredient['kitchenStatus']) => {
      await updateDoc(doc(db, 'ingredients', ingredientId), {
        kitchenStatus,
        updatedAt: serverTimestamp(),
      });
    },
    []
  );

  const recordStockMovement = useCallback(
    async (input: {
      ingredientId: string;
      branchId: string;
      type: 'in' | 'out' | 'adjust';
      source: 'expense' | 'manual' | 'csv' | 'sale' | 'void';
      qtyDelta: number;
      newQty?: number;
      totalCost?: number;
      txDate?: string;
      paidByName?: string;
      note?: string;
    }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const ing = ingredients.find((i) => i.id === input.ingredientId);
      if (!ing) throw new Error('Ingredient not found');

      const curQty = ing.branchStocks?.[input.branchId] ?? 0;
      const nextQty =
        input.type === 'adjust' && input.newQty !== undefined
          ? Math.max(0, input.newQty)
          : input.type === 'out'
          ? Math.max(0, curQty - Math.abs(input.qtyDelta))
          : Math.max(0, curQty + Math.abs(input.qtyDelta));
      const actualDelta = Math.round((nextQty - curQty) * 100) / 100;

      let nextWac = ing.wacCostPerBaseUnit || 0;
      if (input.type === 'in' && input.totalCost && input.totalCost > 0 && actualDelta > 0) {
        const curVal = curQty * nextWac;
        nextWac = Math.round(((curVal + input.totalCost) / Math.max(1, nextQty)) * 100) / 100;
      }

      const nextStatus: Ingredient['kitchenStatus'] =
        nextQty <= 0 ? 'out' : ing.minStock > 0 && nextQty <= ing.minStock ? 'low' : 'ok';

      const batch = writeBatch(db);
      batch.update(doc(db, 'ingredients', ing.id), {
        branchStocks: { ...(ing.branchStocks || {}), [input.branchId]: nextQty },
        wacCostPerBaseUnit: nextWac,
        kitchenStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'stockTransactions', cleanId('stx')),
        stripUndefinedDeep({
          branchId: input.branchId,
          ingredientId: ing.id,
          ingredientName: ing.nameLo || ing.name,
          category: ing.category,
          type: input.type,
          source: input.source,
          qtyDelta: actualDelta,
          qtyAfter: nextQty,
          unit: ing.baseUnit,
          unitCost: nextWac,
          totalCost: input.totalCost,
          txDate: input.txDate || new Date().toISOString().slice(0, 10),
          paidByName: input.paidByName?.trim().slice(0, 120),
          note: input.note?.slice(0, 240),
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        })
      );
      await batch.commit();
    },
    [firebaseUser, ingredients]
  );

  const importIngredientsCsv = useCallback(
    async (
      rows: Array<Record<string, unknown>>,
      branchId: string,
      mode: 'add' | 'replace' | 'add_only' | 'upsert',
      txDate?: string,
      paidByName?: string
    ): Promise<{ created: number; updated: number; skipped: number }> => {
      if (!firebaseUser) return { created: 0, updated: 0, skipped: rows.length };
      let created = 0;
      let updated = 0;
      let skipped = 0;

      for (const r of rows) {
        const sku = String(r.sku ?? '').trim();
        const nameLo = String(r.nameLo ?? r.namelo ?? r.name_lo ?? r.name ?? '').trim();
        const name = String(r.name ?? nameLo).trim();
        if (!nameLo && !name) {
          skipped++;
          continue;
        }
        const existing = ingredients.find(
          (i) =>
            (sku && i.sku.toLowerCase() === sku.toLowerCase()) ||
            i.nameLo.toLowerCase() === nameLo.toLowerCase()
        );
        if (existing && mode === 'add_only') {
          skipped++;
          continue;
        }

        const baseUnitRaw = String(r.baseUnit ?? r.baseunit ?? 'g').toLowerCase();
        const baseUnit: Ingredient['baseUnit'] =
          baseUnitRaw === 'ml' || baseUnitRaw === 'piece' ? baseUnitRaw : 'g';
        const puRaw = String(r.purchaseUnit ?? r.purchaseunit ?? 'kg');
        const purchaseUnit: Ingredient['purchaseUnit'] =
          puRaw === 'L' || puRaw === 'box' || puRaw === 'bag' || puRaw === 'piece'
            ? puRaw
            : 'kg';
        const importQty = Math.max(0, Number(r.stock ?? r.qty ?? 0));
        const curQty = existing?.branchStocks?.[branchId] ?? 0;
        const stockVal =
          existing && mode === 'add' ? Math.round((curQty + importQty) * 100) / 100 : importQty;
        const nextStocks = { ...(existing?.branchStocks || {}), [branchId]: stockVal };

        const savedId = await saveIngredient({
          id: existing?.id,
          sku: sku || existing?.sku || `ING-${ingredients.length + created + 1}`,
          name: name || nameLo,
          nameLo: nameLo || name,
          category: String(r.category ?? existing?.category ?? 'General').trim(),
          baseUnit,
          purchaseUnit,
          conversionFactor: Math.max(
            1,
            Number(r.conversionFactor ?? r.conversionfactor ?? existing?.conversionFactor ?? 1000)
          ),
          minStock: Math.max(0, Number(r.minStock ?? r.minstock ?? existing?.minStock ?? 0)),
          wacCostPerBaseUnit: Math.max(
            0,
            Number(r.wacCostPerBaseUnit ?? r.costperunit ?? existing?.wacCostPerBaseUnit ?? 0)
          ),
          branchStocks: nextStocks,
          kitchenStatus: stockVal <= 0 ? 'out' : 'ok',
        });

        await setDoc(
          doc(db, 'stockTransactions', cleanId('stx')),
          stripUndefinedDeep({
            branchId,
            ingredientId: savedId,
            ingredientName: nameLo || name,
            category: String(r.category ?? 'General').trim(),
            type: existing && mode === 'add' ? 'in' : 'adjust',
            source: 'csv',
            qtyDelta: existing && mode === 'add' ? importQty : stockVal,
            qtyAfter: stockVal,
            unit: baseUnit,
            totalCost: r.totalCost !== undefined ? Number(r.totalCost) : undefined,
            txDate: txDate || new Date().toISOString().slice(0, 10),
            paidByName,
            note: r.note ? String(r.note).slice(0, 240) : 'CSV import',
            createdByUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          })
        );
        if (existing) updated++;
        else created++;
      }
      return { created, updated, skipped };
    },
    [firebaseUser, ingredients, saveIngredient]
  );

  // Members & Promotions
  const createMember = useCallback(
    async (input: {
      name: string;
      phone: string;
      email?: string;
      birthday?: string;
      favoriteNote?: string;
    }): Promise<Member> => {
      if (!firebaseUser) throw new Error('Not signed in');
      const id = cleanId('mem');
      const memberCode = `MB-${String(members.length + 1).padStart(4, '0')}`;
      const welcomePts = settings.loyaltyConfig?.welcomeBonusPoints ?? 20;
      const payload = stripUndefinedDeep({
        memberCode,
        branchId: activeBranchId || DEFAULT_BRANCH_ID,
        name: input.name.trim().slice(0, 120),
        phone: input.phone.trim().slice(0, 40),
        email: input.email?.trim().slice(0, 160),
        tier: 'bronze' as const,
        points: welcomePts,
        lifetimePoints: welcomePts,
        totalSpent: 0,
        visitCount: 0,
        birthday: input.birthday?.trim().slice(0, 20),
        favoriteNote: input.favoriteNote?.trim().slice(0, 240),
        isActive: true,
        lastVisitAtMs: Date.now(),
        createdByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      batch.set(doc(db, 'members', id), payload);
      if (welcomePts > 0) {
        batch.set(doc(db, 'pointTransactions', cleanId('ptx')), {
          branchId: payload.branchId,
          memberId: id,
          memberName: payload.name,
          type: 'bonus',
          pointsDelta: welcomePts,
          balanceAfter: welcomePts,
          note: 'Welcome Bonus',
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return { ...(payload as unknown as Member), id, createdAt: Date.now(), updatedAt: Date.now() };
    },
    [firebaseUser, members.length, settings.loyaltyConfig?.welcomeBonusPoints, activeBranchId]
  );

  const updateMember = useCallback(async (memberId: string, patch: Partial<Member>) => {
    const cleanPatch = stripUndefinedDeep({
      name: patch.name,
      phone: patch.phone,
      email: patch.email,
      tier: patch.tier,
      points: patch.points,
      lifetimePoints: patch.lifetimePoints,
      totalSpent: patch.totalSpent,
      visitCount: patch.visitCount,
      birthday: patch.birthday,
      favoriteNote: patch.favoriteNote,
      isActive: patch.isActive,
      lastVisitAtMs: patch.lastVisitAtMs,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'members', memberId), cleanPatch);
  }, []);

  const adjustMemberPoints = useCallback(
    async (input: {
      memberId: string;
      type: 'earn' | 'redeem' | 'bonus' | 'adjust';
      pointsDelta: number;
      note?: string;
    }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const mem = members.find((m) => m.id === input.memberId);
      if (!mem) throw new Error('Member not found');
      const signedDelta =
        input.type === 'redeem' ? -Math.abs(input.pointsDelta) : input.pointsDelta;
      const nextPts = Math.max(0, (mem.points || 0) + signedDelta);
      const nextLife =
        signedDelta > 0 ? (mem.lifetimePoints || 0) + signedDelta : mem.lifetimePoints || 0;
      const nextTier = computeTierFromLifetimePoints(
        nextLife,
        settings.loyaltyConfig || DEFAULT_LOYALTY_CONFIG
      );

      const batch = writeBatch(db);
      batch.update(doc(db, 'members', mem.id), {
        points: nextPts,
        lifetimePoints: nextLife,
        tier: nextTier,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'pointTransactions', cleanId('ptx')),
        stripUndefinedDeep({
          branchId: mem.branchId,
          memberId: mem.id,
          memberName: mem.name,
          type: input.type,
          pointsDelta: signedDelta,
          balanceAfter: nextPts,
          note: input.note?.slice(0, 240),
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        })
      );
      await batch.commit();
    },
    [firebaseUser, members, settings.loyaltyConfig]
  );

  const savePromotion = useCallback(
    async (
      input: Partial<Promotion> & {
        branchId: string;
        name: string;
        nameLo: string;
        type: Promotion['type'];
        value: number;
        applyPos: boolean;
        applyOnline: boolean;
        isActive: boolean;
      }
    ): Promise<string> => {
      const id = input.id || cleanId('prm');
      const existing = input.id ? promotions.find((p) => p.id === input.id) : undefined;
      const payload = stripUndefinedDeep({
        branchId: input.branchId || 'all',
        name: input.name.trim().slice(0, 120),
        nameLo: input.nameLo.trim().slice(0, 120),
        description: input.description?.trim().slice(0, 300),
        type: input.type,
        code: input.code?.trim().toUpperCase().slice(0, 40),
        value: Math.max(0, Number(input.value) || 0),
        minOrderAmount: input.minOrderAmount,
        maxDiscountAmount: input.maxDiscountAmount,
        buyQty: input.buyQty,
        getQty: input.getQty,
        comboPrice: input.comboPrice,
        targetProductIds: input.targetProductIds,
        targetCategoryIds: input.targetCategoryIds,
        startDate: input.startDate,
        endDate: input.endDate,
        startTime: input.startTime,
        endTime: input.endTime,
        applyPos: Boolean(input.applyPos),
        applyOnline: Boolean(input.applyOnline),
        isActive: Boolean(input.isActive),
        usageCount: input.usageCount ?? existing?.usageCount ?? 0,
      });
      if (existing) {
        await updateDoc(doc(db, 'promotions', id), { ...payload, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'promotions', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return id;
    },
    [promotions]
  );

  const deletePromotion = useCallback(async (promoId: string) => {
    await deleteDoc(doc(db, 'promotions', promoId));
  }, []);

  // Finance: Shifts, Expenses, Accounts
  const openCashShift = useCallback(
    async (branchId: string, accountId: string, openingFloat: number): Promise<string> => {
      if (!firebaseUser) throw new Error('Not signed in');
      const id = cleanId('shf');
      await setDoc(
        doc(db, 'cashShifts', id),
        stripUndefinedDeep({
          branchId,
          accountId,
          shiftDate: new Date().toISOString().slice(0, 10),
          openedByUid: firebaseUser.uid,
          openedByName: userProfile?.displayName || firebaseUser.email || 'Staff',
          openingFloat: Math.max(0, openingFloat),
          expectedCash: Math.max(0, openingFloat),
          status: 'open',
          openedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      return id;
    },
    [firebaseUser, userProfile?.displayName]
  );

  const closeCashShift = useCallback(
    async (shiftId: string, countedCash: number) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const shift = cashShifts.find((s) => s.id === shiftId);
      if (!shift) return;
      const variance = Math.round(countedCash - shift.expectedCash);
      await updateDoc(
        doc(db, 'cashShifts', shiftId),
        stripUndefinedDeep({
          closedByUid: firebaseUser.uid,
          closedByName: userProfile?.displayName || firebaseUser.email || 'Staff',
          countedCash: Math.max(0, countedCash),
          variance,
          status: 'closed',
          closedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    },
    [firebaseUser, cashShifts, userProfile?.displayName]
  );

  const updateCashShift = useCallback(
    async (
      shiftId: string,
      patch: Partial<
        Pick<
          CashShift,
          | 'shiftDate'
          | 'openedByName'
          | 'closedByName'
          | 'openingFloat'
          | 'expectedCash'
          | 'countedCash'
        >
      >
    ) => {
      const shift = cashShifts.find((s) => s.id === shiftId);
      if (!shift) return;
      const expected = patch.expectedCash ?? shift.expectedCash;
      const counted = patch.countedCash ?? shift.countedCash;
      const variance =
        counted !== undefined ? Math.round(counted - expected) : shift.variance;
      await updateDoc(
        doc(db, 'cashShifts', shiftId),
        stripUndefinedDeep({
          ...patch,
          ...(variance !== undefined ? { variance } : {}),
          updatedAt: serverTimestamp(),
        })
      );
    },
    [cashShifts]
  );

  const deleteCashShift = useCallback(async (shiftId: string) => {
    await deleteDoc(doc(db, 'cashShifts', shiftId));
  }, []);

  const createExpense = useCallback(
    async (input: {
      branchId: string;
      category: ExpenseCategory;
      description: string;
      amount: number;
      currency: CurrencyCode;
      accountId: string;
      paidDate?: string;
      paidByName?: string;
      ingredientId?: string;
      purchaseQty?: number;
      purchaseUnit?: string;
      stockAddBaseQty?: number;
    }): Promise<string> => {
      if (!firebaseUser) throw new Error('Not signed in');
      const id = cleanId('exp');
      const rates = settings.exchangeRates || DEFAULT_EXCHANGE_RATES;
      const baseAmount = Math.round(
        convertToBase(input.amount, input.currency, rates, settings.baseCurrency)
      );
      const ing = input.ingredientId
        ? ingredients.find((i) => i.id === input.ingredientId)
        : undefined;

      const batch = writeBatch(db);
      batch.set(
        doc(db, 'expenses', id),
        stripUndefinedDeep({
          branchId: input.branchId,
          category: input.category,
          description: input.description.trim().slice(0, 240),
          amount: Math.max(0, input.amount),
          currency: input.currency,
          baseAmount,
          accountId: input.accountId,
          paidDate: input.paidDate || new Date().toISOString().slice(0, 10),
          paidByName: input.paidByName?.trim().slice(0, 120),
          ingredientId: ing?.id,
          ingredientName: ing ? ing.nameLo || ing.name : undefined,
          purchaseQty: input.purchaseQty,
          purchaseUnit: input.purchaseUnit,
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        })
      );

      const acc = accounts.find((a) => a.id === input.accountId);
      if (acc) {
        const deltaAcc =
          acc.currency === input.currency
            ? input.amount
            : convertToBase(input.amount, input.currency, rates, acc.currency);
        batch.update(doc(db, 'accounts', acc.id), {
          balance: Math.round((acc.balance - deltaAcc) * 100) / 100,
          updatedAt: serverTimestamp(),
        });
      }

      if (ing && input.stockAddBaseQty && input.stockAddBaseQty > 0) {
        const curQty = ing.branchStocks?.[input.branchId] ?? 0;
        const nextQty = Math.round((curQty + input.stockAddBaseQty) * 100) / 100;
        const nextWac =
          Math.round(
            (((curQty * (ing.wacCostPerBaseUnit || 0)) + baseAmount) / Math.max(1, nextQty)) *
              100
          ) / 100;
        batch.update(doc(db, 'ingredients', ing.id), {
          branchStocks: { ...(ing.branchStocks || {}), [input.branchId]: nextQty },
          wacCostPerBaseUnit: nextWac,
          kitchenStatus: nextQty > (ing.minStock || 0) ? 'ok' : 'low',
          updatedAt: serverTimestamp(),
        });
        batch.set(
          doc(db, 'stockTransactions', cleanId('stx')),
          stripUndefinedDeep({
            branchId: input.branchId,
            ingredientId: ing.id,
            ingredientName: ing.nameLo || ing.name,
            category: ing.category,
            type: 'in',
            source: 'expense',
            qtyDelta: input.stockAddBaseQty,
            qtyAfter: nextQty,
            unit: ing.baseUnit,
            unitCost: nextWac,
            totalCost: baseAmount,
            txDate: input.paidDate || new Date().toISOString().slice(0, 10),
            expenseId: id,
            paidByName: input.paidByName,
            note: input.description,
            createdByUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          })
        );
      }

      await batch.commit();
      return id;
    },
    [firebaseUser, settings.exchangeRates, settings.baseCurrency, ingredients, accounts]
  );

  const updateExpense = useCallback(
    async (
      expenseId: string,
      patch: Partial<
        Pick<
          Expense,
          'category' | 'description' | 'amount' | 'currency' | 'accountId' | 'paidDate' | 'paidByName'
        >
      >
    ) => {
      const existing = expenses.find((e) => e.id === expenseId);
      if (!existing) return;
      const rates = settings.exchangeRates || DEFAULT_EXCHANGE_RATES;
      const nextAmt = patch.amount ?? existing.amount;
      const nextCurr = patch.currency ?? existing.currency;
      const nextBase = Math.round(convertToBase(nextAmt, nextCurr, rates, settings.baseCurrency));

      const batch = writeBatch(db);
      batch.update(
        doc(db, 'expenses', expenseId),
        stripUndefinedDeep({
          ...patch,
          baseAmount: nextBase,
        })
      );

      // Reconcile account balance delta if amount or account changed
      const oldAcc = accounts.find((a) => a.id === existing.accountId);
      const newAccId = patch.accountId ?? existing.accountId;
      const newAcc = accounts.find((a) => a.id === newAccId);
      if (oldAcc && newAcc && oldAcc.id === newAcc.id) {
        const oldInAcc =
          oldAcc.currency === existing.currency
            ? existing.amount
            : convertToBase(existing.amount, existing.currency, rates, oldAcc.currency);
        const newInAcc =
          newAcc.currency === nextCurr
            ? nextAmt
            : convertToBase(nextAmt, nextCurr, rates, newAcc.currency);
        const diff = newInAcc - oldInAcc;
        if (Math.abs(diff) > 0.001) {
          batch.update(doc(db, 'accounts', oldAcc.id), {
            balance: Math.round((oldAcc.balance - diff) * 100) / 100,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        if (oldAcc) {
          const oldInAcc =
            oldAcc.currency === existing.currency
              ? existing.amount
              : convertToBase(existing.amount, existing.currency, rates, oldAcc.currency);
          batch.update(doc(db, 'accounts', oldAcc.id), {
            balance: Math.round((oldAcc.balance + oldInAcc) * 100) / 100,
            updatedAt: serverTimestamp(),
          });
        }
        if (newAcc) {
          const newInAcc =
            newAcc.currency === nextCurr
              ? nextAmt
              : convertToBase(nextAmt, nextCurr, rates, newAcc.currency);
          batch.update(doc(db, 'accounts', newAcc.id), {
            balance: Math.round((newAcc.balance - newInAcc) * 100) / 100,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    },
    [expenses, settings.exchangeRates, settings.baseCurrency, accounts]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      const existing = expenses.find((e) => e.id === expenseId);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'expenses', expenseId));
      if (existing) {
        const acc = accounts.find((a) => a.id === existing.accountId);
        if (acc) {
          const rates = settings.exchangeRates || DEFAULT_EXCHANGE_RATES;
          const refundInAcc =
            acc.currency === existing.currency
              ? existing.amount
              : convertToBase(existing.amount, existing.currency, rates, acc.currency);
          batch.update(doc(db, 'accounts', acc.id), {
            balance: Math.round((acc.balance + refundInAcc) * 100) / 100,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    },
    [expenses, accounts, settings.exchangeRates]
  );

  const saveAccount = useCallback(
    async (
      input: Partial<Account> & {
        branchId: string;
        name: string;
        nameLo: string;
        type: Account['type'];
        currency: CurrencyCode;
        balance: number;
      }
    ): Promise<string> => {
      const id = input.id || cleanId('acc');
      const existing = input.id ? accounts.find((a) => a.id === input.id) : undefined;
      const payload = stripUndefinedDeep({
        branchId: input.branchId,
        name: input.name.trim().slice(0, 100),
        nameLo: input.nameLo.trim().slice(0, 100),
        type: input.type,
        currency: input.currency,
        openingBalance: input.openingBalance ?? existing?.openingBalance ?? input.balance,
        balance: Number(input.balance) || 0,
      });
      if (existing) {
        await updateDoc(doc(db, 'accounts', id), { ...payload, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'accounts', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return id;
    },
    [accounts]
  );

  const deleteAccount = useCallback(async (accountId: string) => {
    await deleteDoc(doc(db, 'accounts', accountId));
  }, []);

  // Staff, Invites, Branches & Settings
  const saveStaffInvite = useCallback(
    async (input: {
      email: string;
      displayName: string;
      photoUrl?: string;
      role: StaffRole;
      branchId: string;
      isActive: boolean;
      permissions: PermissionsMap;
    }): Promise<string> => {
      if (!firebaseUser) throw new Error('Not signed in');
      const normalizedEmail = input.email.trim().toLowerCase();
      const id = sanitizeEmailKey(normalizedEmail);
      const existingSnap = await getDoc(doc(db, 'staffInvites', id));
      const payload = stripUndefinedDeep({
        email: normalizedEmail,
        displayName: input.displayName.trim().slice(0, 120) || normalizedEmail.split('@')[0],
        photoUrl: input.photoUrl,
        role: input.role,
        branchId: input.branchId || DEFAULT_BRANCH_ID,
        isActive: Boolean(input.isActive),
        permissions: input.permissions,
        createdByUid: existingSnap.exists()
          ? (existingSnap.data() as StaffInvite).createdByUid
          : firebaseUser.uid,
      });
      if (existingSnap.exists()) {
        await updateDoc(doc(db, 'staffInvites', id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'staffInvites', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return id;
    },
    [firebaseUser]
  );

  const deleteStaffInvite = useCallback(async (inviteId: string) => {
    await deleteDoc(doc(db, 'staffInvites', inviteId));
  }, []);

  const updateStaffUser = useCallback(async (uid: string, patch: Partial<UserProfile>) => {
    await updateDoc(
      doc(db, 'users', uid),
      stripUndefinedDeep({
        ...patch,
        updatedAt: serverTimestamp(),
      })
    );
  }, []);

  const deleteStaffUser = useCallback(async (uid: string) => {
    await deleteDoc(doc(db, 'users', uid));
  }, []);

  const saveEmployee = useCallback(
    async (
      input: Partial<Employee> & {
        branchId: string;
        name: string;
        position: string;
        baseSalary: number;
        isActive: boolean;
        permissions?: PermissionsMap;
      }
    ): Promise<string> => {
      const id = input.id || cleanId('emp');
      const existing = input.id ? employees.find((e) => e.id === input.id) : undefined;
      const empPayload = stripUndefinedDeep({
        branchId: input.branchId,
        name: input.name.trim().slice(0, 120),
        position: input.position.trim().slice(0, 80),
        phone: input.phone?.trim().slice(0, 40),
        email: input.email?.trim().toLowerCase().slice(0, 160),
        photoUrl: input.photoUrl,
        role: input.role,
        allowLogin: input.allowLogin,
        baseSalary: Math.max(0, Number(input.baseSalary) || 0),
        isActive: Boolean(input.isActive),
      });

      if (existing) {
        await updateDoc(doc(db, 'employees', id), {
          ...empPayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'employees', id), {
          ...empPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Sync invite or staff user if allowLogin & email provided
      if (input.allowLogin && input.email && input.role) {
        const cleanEmail = input.email.trim().toLowerCase();
        const perms = input.permissions || getPermissionsForRole(input.role);
        await saveStaffInvite({
          email: cleanEmail,
          displayName: input.name,
          photoUrl: input.photoUrl,
          role: input.role,
          branchId: input.role === 'owner' ? 'all' : input.branchId,
          isActive: Boolean(input.isActive),
          permissions: perms,
        });
        const existingUser = staffUsers.find(
          (u) => u.email.toLowerCase() === cleanEmail
        );
        if (existingUser && existingUser.uid !== firebaseUser?.uid) {
          await updateStaffUser(existingUser.uid, {
            displayName: input.name,
            photoUrl: input.photoUrl,
            role: input.role,
            branchId: input.role === 'owner' ? 'all' : input.branchId,
            isActive: Boolean(input.isActive),
            permissions: perms,
          });
        }
      }

      return id;
    },
    [employees, saveStaffInvite, staffUsers, firebaseUser?.uid, updateStaffUser]
  );

  const deleteEmployee = useCallback(async (employeeId: string) => {
    await deleteDoc(doc(db, 'employees', employeeId));
  }, []);

  const saveBusinessSettings = useCallback(
    async (patch: Partial<BusinessSettings>) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const ref = doc(db, 'businessSettings', SETTINGS_DOC_ID);
      try {
        const snap = await getDoc(ref);
        const existingData = snap.exists() ? snap.data() : undefined;
        const merged = stripUndefinedDeep({
          ...settings,
          ...patch,
          createdAt: existingData?.createdAt || settings.createdAt || serverTimestamp(),
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
        delete (merged as { id?: string }).id;
        if (snap.exists()) {
          await updateDoc(ref, merged);
        } else {
          await setDoc(ref, { ...merged, createdAt: serverTimestamp() });
        }
        void writeAudit('update_settings', 'businessSettings', SETTINGS_DOC_ID, 'Updated business settings');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `businessSettings/${SETTINGS_DOC_ID}`);
      }
    },
    [firebaseUser, settings, writeAudit]
  );

  const saveBranch = useCallback(
    async (
      input: Partial<Branch> & { code: string; name: string; nameLo: string; isActive: boolean }
    ): Promise<string> => {
      const id = input.id || cleanId('br');
      const existing = input.id ? branches.find((b) => b.id === input.id) : undefined;
      const payload = stripUndefinedDeep({
        code: input.code.trim().slice(0, 32),
        name: input.name.trim().slice(0, 120),
        nameLo: input.nameLo.trim().slice(0, 120),
        address: input.address?.trim().slice(0, 250),
        phone: input.phone?.trim().slice(0, 40),
        openHours: input.openHours?.trim().slice(0, 80),
        isActive: Boolean(input.isActive),
      });
      if (existing) {
        await updateDoc(doc(db, 'branches', id), { ...payload, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'branches', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return id;
    },
    [branches]
  );

  const deleteBranch = useCallback(async (branchId: string) => {
    await deleteDoc(doc(db, 'branches', branchId));
  }, []);

  const exportFullBackup = useCallback((): Record<string, unknown> => {
    return {
      exportedAt: new Date().toISOString(),
      version: 1,
      settings,
      branches,
      categories,
      modifierGroups,
      products,
      recipes,
      ingredients,
      tables,
      promotions,
      accounts,
      members,
      employees,
    };
  }, [
    settings,
    branches,
    categories,
    modifierGroups,
    products,
    recipes,
    ingredients,
    tables,
    promotions,
    accounts,
    members,
    employees,
  ]);

  const restoreFullBackup = useCallback(
    async (payload: Record<string, unknown>): Promise<number> => {
      if (!firebaseUser) throw new Error('Not signed in');
      const cols: Array<[string, unknown]> = [
        ['branches', payload.branches],
        ['categories', payload.categories],
        ['modifierGroups', payload.modifierGroups],
        ['products', payload.products],
        ['recipes', payload.recipes],
        ['ingredients', payload.ingredients],
        ['promotions', payload.promotions],
        ['accounts', payload.accounts],
        ['employees', payload.employees],
      ];
      let restored = 0;
      const batch = writeBatch(db);
      for (const [colName, arr] of cols) {
        if (!Array.isArray(arr)) continue;
        for (const item of arr) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const id = typeof rec.id === 'string' && rec.id ? rec.id : cleanId(colName.slice(0, 3));
          const copy = stripUndefinedDeep({ ...rec });
          delete copy.id;
          batch.set(doc(db, colName, id), {
            ...copy,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          restored++;
        }
      }
      if (restored > 0) {
        await batch.commit();
      }
      void writeAudit('restore_backup', 'system', 'backup', `Restored ${restored} records`);
      return restored;
    },
    [firebaseUser, writeAudit]
  );

  const value = useMemo<CafeContextValue>(
    () => ({
      firebaseUser,
      authReady,
      authBusy,
      accessDeniedMessage,
      userProfile,
      language,
      setLanguage,
      displayCurrency,
      setDisplayCurrency,
      settings,
      branches,
      activeBranchId,
      setActiveBranchId,
      categories,
      modifierGroups,
      products,
      recipes,
      ingredients,
      stockTransactions,
      tables,
      publicTables,
      reservations,
      publicTableSlots,
      orders,
      onlineOrders,
      kitchenTickets,
      payments,
      accounts,
      cashShifts,
      expenses,
      employees,
      staffUsers,
      staffInvites,
      members,
      pointTransactions,
      promotions,
      auditLogs,
      hasPermission,
      loginWithGoogle,
      loginWithGoogleRedirect,
      cancelAuthBusy,
      logout,
      savePosOrder,
      completeOrderPayment,
      recordCreditRepayment,
      cancelOrder,
      voidCompletedOrder,
      moveOrderTable,
      mergeOrderTables,
      splitOrderToTable,
      updateCreditOrderInfo,
      submitPublicOnlineOrder,
      updateOnlineOrderStatus,
      updateKitchenTicketStatus,
      saveTable,
      deleteTable,
      updateTableStatus,
      updateTableGuests,
      createPublicReservation,
      createStaffReservation,
      updateReservationStatus,
      updateReservationDetails,
      prepareReservationOrder,
      fireReservationPreOrderToKitchen,
      saveCategory,
      deleteCategory,
      saveModifierGroup,
      deleteModifierGroup,
      importModifierGroupsCsv,
      saveProduct,
      deleteProduct,
      importProductsCsv,
      saveRecipeGuide,
      autoGenerateMissingRecipes,
      saveIngredient,
      deleteIngredient,
      setIngredientKitchenStatus,
      recordStockMovement,
      importIngredientsCsv,
      createMember,
      updateMember,
      adjustMemberPoints,
      savePromotion,
      deletePromotion,
      openCashShift,
      closeCashShift,
      updateCashShift,
      deleteCashShift,
      createExpense,
      updateExpense,
      deleteExpense,
      saveAccount,
      deleteAccount,
      saveEmployee,
      deleteEmployee,
      saveStaffInvite,
      deleteStaffInvite,
      updateStaffUser,
      deleteStaffUser,
      saveBusinessSettings,
      saveBranch,
      deleteBranch,
      exportFullBackup,
      restoreFullBackup,
    }),
    [
      firebaseUser,
      authReady,
      authBusy,
      accessDeniedMessage,
      userProfile,
      language,
      setLanguage,
      displayCurrency,
      setDisplayCurrency,
      settings,
      branches,
      activeBranchId,
      categories,
      modifierGroups,
      products,
      recipes,
      ingredients,
      stockTransactions,
      tables,
      publicTables,
      reservations,
      publicTableSlots,
      orders,
      onlineOrders,
      kitchenTickets,
      payments,
      accounts,
      cashShifts,
      expenses,
      employees,
      staffUsers,
      staffInvites,
      members,
      pointTransactions,
      promotions,
      auditLogs,
      hasPermission,
      loginWithGoogle,
      loginWithGoogleRedirect,
      cancelAuthBusy,
      logout,
      savePosOrder,
      completeOrderPayment,
      recordCreditRepayment,
      cancelOrder,
      voidCompletedOrder,
      moveOrderTable,
      mergeOrderTables,
      splitOrderToTable,
      updateCreditOrderInfo,
      submitPublicOnlineOrder,
      updateOnlineOrderStatus,
      updateKitchenTicketStatus,
      saveTable,
      deleteTable,
      updateTableStatus,
      updateTableGuests,
      createPublicReservation,
      createStaffReservation,
      updateReservationStatus,
      updateReservationDetails,
      prepareReservationOrder,
      fireReservationPreOrderToKitchen,
      saveCategory,
      deleteCategory,
      saveModifierGroup,
      deleteModifierGroup,
      importModifierGroupsCsv,
      saveProduct,
      deleteProduct,
      importProductsCsv,
      saveRecipeGuide,
      autoGenerateMissingRecipes,
      saveIngredient,
      deleteIngredient,
      setIngredientKitchenStatus,
      recordStockMovement,
      importIngredientsCsv,
      createMember,
      updateMember,
      adjustMemberPoints,
      savePromotion,
      deletePromotion,
      openCashShift,
      closeCashShift,
      updateCashShift,
      deleteCashShift,
      createExpense,
      updateExpense,
      deleteExpense,
      saveAccount,
      deleteAccount,
      saveEmployee,
      deleteEmployee,
      saveStaffInvite,
      deleteStaffInvite,
      updateStaffUser,
      deleteStaffUser,
      saveBusinessSettings,
      saveBranch,
      deleteBranch,
      exportFullBackup,
      restoreFullBackup,
    ]
  );

  return <CafeContext.Provider value={value}>{children}</CafeContext.Provider>;
};

export function useCafe(): CafeContextValue {
  const ctx = useContext(CafeContext);
  if (!ctx) {
    throw new Error('useCafe must be used inside a CafeProvider');
  }
  return ctx;
}

export function useCafeOptional(): CafeContextValue | undefined {
  return useContext(CafeContext);
}
