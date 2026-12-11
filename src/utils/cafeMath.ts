import {
  CurrencyCode,
  LoyaltyConfig,
  MemberTier,
  ModuleKey,
  PermissionsMap,
  StaffRole,
} from '../types/cafe';

export const DEFAULT_EXCHANGE_RATES: Record<CurrencyCode, number> = {
  LAK: 1,
  THB: 650,
  USD: 22000,
};

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  enabled: true,
  earnPerBaseAmount: 10000,
  earnPerAmount: 10000,
  pointValueBase: 500,
  welcomeBonusPoints: 20,
  minRedeemPoints: 10,
  tiers: {
    bronze: { minLifetimePoints: 0, discountPct: 0, earnMultiplier: 1 },
    silver: { minLifetimePoints: 200, discountPct: 3, earnMultiplier: 1.2 },
    gold: { minLifetimePoints: 600, discountPct: 5, earnMultiplier: 1.5 },
    vip: { minLifetimePoints: 1500, discountPct: 10, earnMultiplier: 2 },
  },
};

export function convertToBase(
  amount: number,
  sourceCurrency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_EXCHANGE_RATES,
  baseCurrency: CurrencyCode = 'LAK'
): number {
  if (!Number.isFinite(amount)) return 0;
  if (sourceCurrency === baseCurrency) return amount;
  const sourceRate = rates[sourceCurrency] || DEFAULT_EXCHANGE_RATES[sourceCurrency] || 1;
  const baseRate = rates[baseCurrency] || DEFAULT_EXCHANGE_RATES[baseCurrency] || 1;
  return (amount * sourceRate) / baseRate;
}

export function convertFromBase(
  amountBase: number,
  targetCurrency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_EXCHANGE_RATES,
  baseCurrency: CurrencyCode = 'LAK'
): number {
  if (!Number.isFinite(amountBase)) return 0;
  if (targetCurrency === baseCurrency) return amountBase;
  const targetRate = rates[targetCurrency] || DEFAULT_EXCHANGE_RATES[targetCurrency] || 1;
  const baseRate = rates[baseCurrency] || DEFAULT_EXCHANGE_RATES[baseCurrency] || 1;
  return (amountBase * baseRate) / targetRate;
}

export function formatMoney(amount: number, currency: CurrencyCode = 'LAK'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'USD') {
    return `$${safe.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (currency === 'THB') {
    const rounded = Math.round(safe);
    return `฿${rounded.toLocaleString('en-US')}`;
  }
  const rounded = Math.round(safe);
  return `${rounded.toLocaleString('en-US')} ₭`;
}

export function formatReadableQty(qty: number): string {
  if (!Number.isFinite(qty)) return '0';
  if (Math.abs(qty - Math.round(qty)) < 0.001) {
    return Math.round(qty).toLocaleString('en-US');
  }
  const rounded = Math.round(qty * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function calculatePointsEarned(
  netTotalBase: number,
  tier: MemberTier,
  loyalty: LoyaltyConfig = DEFAULT_LOYALTY_CONFIG
): number {
  if (!loyalty.enabled || netTotalBase <= 0) return 0;
  const earnUnit = Math.max(1, loyalty.earnPerBaseAmount || loyalty.earnPerAmount || 10000);
  const multiplier = loyalty.tiers?.[tier]?.earnMultiplier ?? 1;
  return Math.max(0, Math.floor((netTotalBase / earnUnit) * multiplier));
}

export function computeTierFromLifetimePoints(
  lifetimePoints: number,
  loyalty: LoyaltyConfig = DEFAULT_LOYALTY_CONFIG
): MemberTier {
  const tiers = loyalty.tiers || DEFAULT_LOYALTY_CONFIG.tiers;
  if (lifetimePoints >= (tiers.vip?.minLifetimePoints ?? 1500)) return 'vip';
  if (lifetimePoints >= (tiers.gold?.minLifetimePoints ?? 600)) return 'gold';
  if (lifetimePoints >= (tiers.silver?.minLifetimePoints ?? 200)) return 'silver';
  return 'bronze';
}

export function getNextTierInfo(
  lifetimePoints: number,
  loyalty: LoyaltyConfig = DEFAULT_LOYALTY_CONFIG
): {
  currentTier: MemberTier;
  nextTier: MemberTier | null;
  remaining: number;
  progressPct: number;
} {
  const tiers = loyalty.tiers || DEFAULT_LOYALTY_CONFIG.tiers;
  const order: MemberTier[] = ['bronze', 'silver', 'gold', 'vip'];
  const currentTier = computeTierFromLifetimePoints(lifetimePoints, loyalty);
  const idx = order.indexOf(currentTier);
  const nextTier = idx < order.length - 1 ? order[idx + 1] : null;
  if (!nextTier) {
    return { currentTier, nextTier: null, remaining: 0, progressPct: 100 };
  }
  const curMin = tiers[currentTier]?.minLifetimePoints ?? 0;
  const nextMin = tiers[nextTier]?.minLifetimePoints ?? curMin + 100;
  const span = Math.max(1, nextMin - curMin);
  const remaining = Math.max(0, nextMin - lifetimePoints);
  const progressPct = Math.min(100, Math.max(0, Math.round(((lifetimePoints - curMin) / span) * 100)));
  return { currentTier, nextTier, remaining, progressPct };
}

const ALL_MODULES: ModuleKey[] = [
  'dashboard',
  'pos',
  'tables',
  'kds',
  'menu',
  'recipes',
  'inventory',
  'members',
  'finance',
  'employees',
  'online_orders',
  'settings',
];

const fullCrud = () => ({
  view: true,
  create: true,
  edit: true,
  delete: true,
  export: true,
});

const viewOnly = () => ({
  view: true,
  create: false,
  edit: false,
  delete: false,
  export: false,
});

const nonePerms = () => ({
  view: false,
  create: false,
  edit: false,
  delete: false,
  export: false,
});

export function getPermissionsForRole(role: StaffRole): PermissionsMap {
  if (role === 'owner') {
    const out: PermissionsMap = {};
    for (const m of ALL_MODULES) out[m] = fullCrud();
    return out;
  }

  if (role === 'manager') {
    const out: PermissionsMap = {};
    for (const m of ALL_MODULES) {
      out[m] =
        m === 'settings'
          ? { view: true, create: false, edit: false, delete: false, export: false }
          : fullCrud();
    }
    return out;
  }

  if (role === 'cashier') {
    return {
      dashboard: viewOnly(),
      pos: { view: true, create: true, edit: true, delete: false, export: true },
      tables: { view: true, create: true, edit: true, delete: false, export: false },
      kds: { view: true, create: false, edit: true, delete: false, export: false },
      menu: viewOnly(),
      recipes: viewOnly(),
      inventory: viewOnly(),
      members: { view: true, create: true, edit: true, delete: false, export: false },
      finance: { view: true, create: true, edit: false, delete: false, export: false },
      employees: nonePerms(),
      online_orders: { view: true, create: true, edit: true, delete: false, export: false },
      settings: nonePerms(),
    };
  }

  if (role === 'barista' || role === 'kitchen') {
    return {
      dashboard: nonePerms(),
      pos: nonePerms(),
      tables: viewOnly(),
      kds: { view: true, create: false, edit: true, delete: false, export: false },
      menu: viewOnly(),
      recipes: viewOnly(),
      inventory: { view: true, create: false, edit: true, delete: false, export: false },
      members: nonePerms(),
      finance: nonePerms(),
      employees: nonePerms(),
      online_orders: viewOnly(),
      settings: nonePerms(),
    };
  }

  // storekeeper
  return {
    dashboard: viewOnly(),
    pos: nonePerms(),
    tables: nonePerms(),
    kds: nonePerms(),
    menu: viewOnly(),
    recipes: viewOnly(),
    inventory: { view: true, create: true, edit: true, delete: true, export: true },
    members: nonePerms(),
    finance: { view: true, create: true, edit: false, delete: false, export: false },
    employees: nonePerms(),
    online_orders: nonePerms(),
    settings: nonePerms(),
  };
}
