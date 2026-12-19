export type LanguageCode = 'lo' | 'en';
export type CurrencyCode = 'LAK' | 'THB' | 'USD';
export type StationType = 'kitchen' | 'bar' | 'dessert';
export type StaffRole = 'owner' | 'manager' | 'cashier' | 'kitchen' | 'barista' | 'store';

export type ModuleKey =
  | 'dashboard'
  | 'pos'
  | 'tables'
  | 'kds'
  | 'menu'
  | 'recipes'
  | 'inventory'
  | 'members'
  | 'finance'
  | 'employees'
  | 'online_orders'
  | 'settings';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'export';

export type PermissionsMap = Partial<Record<ModuleKey, Partial<Record<PermissionAction, boolean>>>>;

export type AppView =
  | 'home'
  | 'storefront'
  | 'customer_display'
  | 'tables_display'
  | 'pos'
  | 'tables'
  | 'kds'
  | 'recipes'
  | 'members'
  | 'promotions'
  | 'menu'
  | 'inventory'
  | 'online_orders'
  | 'dashboard'
  | 'finance'
  | 'employees'
  | 'settings';

export type MemberTier = 'bronze' | 'silver' | 'gold' | 'vip';

export type ExpenseCategory =
  | 'ingredients'
  | 'payroll'
  | 'rent'
  | 'electricity'
  | 'water'
  | 'internet'
  | 'repair'
  | 'marketing'
  | 'other';

export type ReservationStatus = 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled';

export type PromotionType = 'percent_off' | 'fixed_off' | 'buy_x_get_y' | 'combo';

export type TableStatus = 'available' | 'occupied' | 'reserved' | 'billing' | 'cleaning';

export type PaymentMethodType = 'cash' | 'bank_transfer' | 'qr';

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';

export type FirestoreTime = unknown;

export interface LoyaltyTierRule {
  minLifetimePoints: number;
  discountPct: number;
  earnMultiplier: number;
}

export interface LoyaltyConfig {
  enabled: boolean;
  earnPerBaseAmount: number;
  earnPerAmount?: number;
  pointValueBase: number;
  welcomeBonusPoints: number;
  minRedeemPoints: number;
  tiers: Record<MemberTier, LoyaltyTierRule>;
}

export interface PrinterConfig {
  receiptWidth?: '80mm' | '58mm';
  autoPrintKitchen?: boolean;
  cashDrawerPulse?: boolean;
  publicShareUrl?: string;
}

export interface ManagerPinConfig {
  enabled: boolean;
  pinHash?: string;
  requireForVoid?: boolean;
  requireForDiscount?: boolean;
  requireForCredit?: boolean;
  discountThresholdPct?: number;
}

export interface VoiceAssistantConfig {
  assistantName: string;
  voiceGender: 'female' | 'male';
  voiceName: 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
  micDistance: 'close' | 'medium' | 'far';
  quotaSaverMode?: boolean;
}

export interface BusinessSettings {
  id: string;
  businessName: string;
  businessNameLo: string;
  tagline?: string;
  taglineLo?: string;
  heroSubtitle?: string;
  heroSubtitleLo?: string;
  heroImageUrl?: string;
  ownerName?: string;
  ownerEmail?: string;
  baseCurrency: CurrencyCode;
  exchangeRates: Record<CurrencyCode, number>;
  taxRate: number;
  serviceChargeRate: number;
  posBillAutoHideMinutes?: number;
  receiptFooter?: string;
  loyaltyConfig?: LoyaltyConfig;
  printerConfig?: PrinterConfig;
  managerPinConfig?: ManagerPinConfig;
  voiceAssistantConfig?: VoiceAssistantConfig;
  updatedByUid: string;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  nameLo: string;
  address?: string;
  phone?: string;
  openHours?: string;
  isActive: boolean;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
  role: StaffRole;
  branchId: string;
  isActive: boolean;
  permissions: PermissionsMap;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface StaffInvite {
  id: string;
  email: string;
  displayName: string;
  photoUrl?: string;
  role: StaffRole;
  branchId: string;
  isActive: boolean;
  permissions: PermissionsMap;
  createdByUid: string;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface Category {
  id: string;
  name: string;
  nameLo: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface ModifierOption {
  id: string;
  name: string;
  nameLo: string;
  priceDelta: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  nameLo: string;
  required: boolean;
  multiSelect: boolean;
  options: ModifierOption[];
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface BranchProductOverride {
  price?: number;
  available?: boolean;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  nameLo: string;
  description?: string;
  descriptionLo?: string;
  categoryId: string;
  station: StationType;
  price: number;
  cost: number;
  prepMinutes?: number;
  imageUrl?: string;
  modifierGroupIds?: string[];
  branchOverrides?: Record<string, BranchProductOverride>;
  showOnline: boolean;
  isActive: boolean;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface RecipeVariant {
  id: string;
  label: string;
  labelLo: string;
  tempTag?: string;
  scaleFactor: number;
}

export interface RecipeIngredientLine {
  id: string;
  ingredientId?: string;
  name: string;
  nameLo: string;
  qty: number;
  unitLabel: string;
  unitLabelLo: string;
  lineCost?: number;
}

export interface RecipeStep {
  stepNo: number;
  title: string;
  titleLo: string;
  instruction: string;
  instructionLo: string;
  durationSec?: number;
  tip?: string;
  tipLo?: string;
}

export interface RecipeGuide {
  id: string;
  productId: string;
  prepMinutes: number;
  servingVessel?: string;
  servingVesselLo?: string;
  yieldLabel?: string;
  yieldLabelLo?: string;
  variants?: RecipeVariant[];
  ingredients: RecipeIngredientLine[];
  steps: RecipeStep[];
  garnishNote?: string;
  garnishNoteLo?: string;
  allergens?: string[];
  totalCost: number;
  note?: string;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface Ingredient {
  id: string;
  sku: string;
  name: string;
  nameLo: string;
  category: string;
  baseUnit: 'g' | 'ml' | 'piece';
  purchaseUnit: 'kg' | 'L' | 'box' | 'bag' | 'piece';
  conversionFactor: number;
  minStock: number;
  wacCostPerBaseUnit: number;
  branchStocks: Record<string, number>;
  kitchenStatus: 'ok' | 'low' | 'out';
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface StockTransaction {
  id: string;
  branchId: string;
  ingredientId: string;
  ingredientName: string;
  category?: string;
  type: 'in' | 'out' | 'adjust';
  source: 'expense' | 'manual' | 'csv' | 'sale' | 'void';
  qtyDelta: number;
  qtyAfter: number;
  unit: string;
  unitCost?: number;
  totalCost?: number;
  txDate: string;
  expenseId?: string;
  orderId?: string;
  orderNumber?: string;
  paidByName?: string;
  note?: string;
  createdByUid: string;
  createdAt?: FirestoreTime;
}

export interface TableReservationSummary {
  guestName?: string;
  guestPhone?: string;
  time?: string;
  guests?: number;
  reservationId?: string;
}

export interface DiningTable {
  id: string;
  branchId: string;
  code: string;
  name: string;
  nameLo?: string;
  zone: string;
  zoneLo?: string;
  seats: number;
  actualGuests?: number;
  occupiedAtMs?: number;
  status: TableStatus;
  currentOrderId?: string;
  reservation?: TableReservationSummary;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface PublicTable {
  id: string;
  branchId: string;
  code: string;
  name: string;
  nameLo?: string;
  zone: string;
  zoneLo?: string;
  seats: number;
  status: TableStatus;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface SelectedModifier {
  groupId?: string;
  groupName: string;
  optionId?: string;
  optionName: string;
  priceDelta: number;
}

export interface OrderItem {
  lineId: string;
  productId: string;
  name: string;
  nameLo: string;
  station: StationType;
  qty: number;
  unitPrice: number;
  unitCost?: number;
  modifiers?: SelectedModifier[];
  note?: string;
  lineTotal: number;
  sentToKds?: boolean;
  sentQty?: number;
  giftedToTableIds?: string[];
  voided?: boolean;
}

export interface TableReservation {
  id: string;
  reservationNumber: string;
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
  linkedOrderId?: string;
  status: ReservationStatus;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface PublicTableSlot {
  id: string;
  branchId: string;
  tableId: string;
  date: string;
  time: string;
  guests: number;
  status: ReservationStatus;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface Order {
  id: string;
  orderNumber: string;
  branchId: string;
  source: 'pos' | 'online';
  orderType: OrderType;
  tableId?: string;
  tableName?: string;
  guestCount?: number;
  memberId?: string;
  memberName?: string;
  memberTier?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  items: OrderItem[];
  currency: CurrencyCode;
  exchangeRatesSnapshot: Record<CurrencyCode, number>;
  subtotal: number;
  discountAmount: number;
  memberDiscountAmount?: number;
  promoId?: string;
  promoName?: string;
  promoCode?: string;
  promoDiscountAmount?: number;
  pointsRedeemed?: number;
  pointsDiscountAmount?: number;
  pointsEarned?: number;
  serviceChargeAmount: number;
  taxAmount: number;
  netTotal: number;
  paidAmount: number;
  dueAmount: number;
  cogsCost: number;
  status: 'open' | 'sent' | 'completed' | 'cancelled';
  paymentStatus: 'unpaid' | 'partial' | 'pending_verification' | 'paid' | 'credit';
  note?: string;
  isHeld?: boolean;
  heldAtMs?: number;
  isCredit?: boolean;
  creditDueDate?: string;
  creditNote?: string;
  stockDeducted?: boolean;
  paidForTableNames?: string;
  voidReason?: string;
  voidedByEmail?: string;
  voidedAtMs?: number;
  openedAtMs?: number;
  createdByUid: string;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface OnlineOrder {
  id: string;
  orderNumber: string;
  branchId: string;
  orderType: 'pickup' | 'delivery';
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  note?: string;
  items: OrderItem[];
  currency: CurrencyCode;
  exchangeRatesSnapshot: Record<CurrencyCode, number>;
  subtotal: number;
  promoCode?: string;
  promoName?: string;
  promoDiscountAmount?: number;
  netTotal: number;
  paymentMethod: PaymentMethodType;
  paymentReference?: string;
  paymentStatus: 'unpaid' | 'pending_verification' | 'verified';
  status: 'received' | 'confirmed' | 'preparing' | 'ready' | 'delivering' | 'completed' | 'cancelled';
  linkedOrderId?: string;
  posOpened?: boolean;
  handedOver?: boolean;
  billingStarted?: boolean;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface KitchenTicket {
  id: string;
  ticketNumber: string;
  branchId: string;
  orderId: string;
  orderNumber: string;
  source: 'pos' | 'online';
  orderType?: 'dine_in' | 'takeaway' | 'delivery' | 'pickup';
  tableName: string;
  customerName?: string;
  customerPhone?: string;
  station: StationType;
  items: OrderItem[];
  status: 'pending' | 'preparing' | 'ready' | 'served';
  printed: boolean;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface Payment {
  id: string;
  branchId: string;
  orderId: string;
  orderNumber: string;
  accountId: string;
  method: PaymentMethodType;
  currency: CurrencyCode;
  amount: number;
  exchangeRate: number;
  baseAmount: number;
  cashTendered?: number;
  changeAmount?: number;
  reference?: string;
  status: 'pending_verification' | 'verified' | 'refunded';
  createdByUid: string;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface Account {
  id: string;
  branchId: string;
  name: string;
  nameLo: string;
  type: 'cash_drawer' | 'bank' | 'qr' | 'petty_cash';
  currency: CurrencyCode;
  openingBalance?: number;
  balance: number;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface CashShift {
  id: string;
  branchId: string;
  accountId: string;
  shiftDate?: string;
  openedByUid: string;
  openedByName: string;
  closedByUid?: string;
  closedByName?: string;
  openingFloat: number;
  expectedCash: number;
  countedCash?: number;
  variance?: number;
  status: 'open' | 'closed';
  openedAt?: FirestoreTime;
  closedAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface Expense {
  id: string;
  branchId: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: CurrencyCode;
  baseAmount: number;
  accountId: string;
  paidDate?: string;
  paidByName?: string;
  ingredientId?: string;
  ingredientName?: string;
  purchaseQty?: number;
  purchaseUnit?: string;
  createdByUid: string;
  createdAt?: FirestoreTime;
}

export interface Employee {
  id: string;
  branchId: string;
  name: string;
  position: string;
  phone?: string;
  email?: string;
  photoUrl?: string;
  role?: StaffRole;
  allowLogin?: boolean;
  baseSalary: number;
  isActive: boolean;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface Member {
  id: string;
  memberCode: string;
  branchId: string;
  name: string;
  phone: string;
  email?: string;
  tier: MemberTier;
  points: number;
  lifetimePoints: number;
  totalSpent: number;
  visitCount: number;
  birthday?: string;
  favoriteNote?: string;
  isActive: boolean;
  lastVisitAtMs?: number;
  createdByUid: string;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface PointTransaction {
  id: string;
  branchId: string;
  memberId: string;
  memberName: string;
  type: 'earn' | 'redeem' | 'bonus' | 'adjust';
  pointsDelta: number;
  balanceAfter: number;
  orderId?: string;
  orderNumber?: string;
  note?: string;
  createdByUid: string;
  createdAt?: FirestoreTime;
}

export interface Promotion {
  id: string;
  branchId: string;
  name: string;
  nameLo: string;
  description?: string;
  type: PromotionType;
  code?: string;
  value: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number;
  buyQty?: number;
  getQty?: number;
  comboPrice?: number;
  targetProductIds?: string[];
  targetCategoryIds?: string[];
  startDate?: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  applyPos: boolean;
  applyOnline: boolean;
  isActive: boolean;
  usageCount: number;
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface AuditLog {
  id: string;
  branchId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt?: FirestoreTime;
}

export interface AlertJumpTarget {
  view: AppView;
  posOrderId?: string;
  onlineOrderId?: string;
  reservationId?: string;
  kdsTicketId?: string;
  kdsStation?: 'all' | StationType;
  ingredientId?: string;
}

