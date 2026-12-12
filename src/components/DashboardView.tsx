import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Globe,
  Minus,
  Package,
  Receipt,
  Scale,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { ExpenseCategory, LanguageCode } from '../types/cafe';
import { convertFromBase, DEFAULT_EXCHANGE_RATES, formatMoney } from '../utils/cafeMath';
import { downloadCsv, formatDateYYYYMMDD, formatTimeHHMM, timestampToMs } from '../utils/csvHelper';
import { tr } from '../constants/i18n';

type Granularity = 'daily' | 'monthly' | 'yearly';
type ChartMode = 'bar' | 'area' | 'hourly';
type MixMode = 'channel' | 'payment';
type DailyWindow = 7 | 14 | 30;

const EXPENSE_META: Record<ExpenseCategory, { lo: string; en: string; color: string }> = {
  ingredients: { lo: 'ວັດຖຸດິບ', en: 'Ingredients', color: '#14532D' },
  payroll: { lo: 'ເງິນເດືອນ', en: 'Payroll', color: '#B45309' },
  rent: { lo: 'ຄ່າເຊົ່າ', en: 'Rent', color: '#1E3A5F' },
  electricity: { lo: 'ຄ່າໄຟຟ້າ', en: 'Electricity', color: '#D97706' },
  water: { lo: 'ຄ່ານ້ຳປະປາ', en: 'Water', color: '#0284C7' },
  internet: { lo: 'ອິນເຕີເນັດ', en: 'Internet', color: '#4F46E5' },
  repair: { lo: 'ສ້ອມແປງ', en: 'Repairs', color: '#991B1B' },
  marketing: { lo: 'ການຕະຫຼາດ', en: 'Marketing', color: '#7C3AED' },
  other: { lo: 'ອື່ນໆ', en: 'Other', color: '#6B756D' },
};

const MONTH_SHORT_LO = [
  'ມ.ກ.', 'ກ.ພ.', 'ມີ.ນ.', 'ມ.ສ.', 'ພ.ພ.', 'ມິ.ຖ.',
  'ກ.ລ.', 'ສ.ຫ.', 'ກ.ຍ.', 'ຕ.ລ.', 'ພ.ຈ.', 'ທ.ວ.',
];
const MONTH_SHORT_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseYMD(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map((x) => Number(x));
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0);
}

function addDaysYMD(ymd: string, delta: number): string {
  const d = parseYMD(ymd);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function addMonthsYM(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map((x) => Number(x));
  const d = new Date(y || 2026, (m || 1) - 1 + delta, 1, 12, 0, 0);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function formatShortDay(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

function formatFullDayLabel(ymd: string, lang: LanguageCode): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  const monthTxt = lang === 'lo' ? MONTH_SHORT_LO[mIdx] : MONTH_SHORT_EN[mIdx];
  return `${Number(parts[2])} ${monthTxt} ${parts[0]}`;
}

function formatMonthLabel(ym: string, lang: LanguageCode): string {
  const parts = ym.split('-');
  if (parts.length !== 2) return ym;
  const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  return `${lang === 'lo' ? MONTH_SHORT_LO[mIdx] : MONTH_SHORT_EN[mIdx]} ${parts[0]}`;
}

function normalizeDateKey(ts: unknown, fallbackYmd?: string): string {
  if (fallbackYmd && /^\d{4}-\d{2}-\d{2}$/.test(fallbackYmd.trim())) {
    return fallbackYmd.trim();
  }
  const ms = timestampToMs(ts);
  return ms > 0 ? formatDateYYYYMMDD(ms) : '';
}

function compactAxisNum(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}K`;
  return `${sign}${Math.round(abs)}`;
}

function calcDeltaPct(current: number, previous: number): {
  pct: number | null;
  diff: number;
  direction: 'up' | 'down' | 'flat';
} {
  const diff = current - previous;
  if (Math.abs(diff) < 0.0001) return { pct: 0, diff: 0, direction: 'flat' };
  if (previous === 0) {
    return { pct: current > 0 ? 100 : -100, diff, direction: current > 0 ? 'up' : 'down' };
  }
  const pct = (diff / Math.abs(previous)) * 100;
  return { pct, diff, direction: diff > 0 ? 'up' : 'down' };
}

interface PeriodBucket {
  key: string;
  label: string;
  fullLabel: string;
  revenue: number;
  cogs: number;
  expenses: number;
  cashDiff: number;
  netProfit: number;
  marginPct: number;
  paidBills: number;
  totalBills: number;
  guests: number;
  dineInBills: number;
  takeawayBills: number;
  deliveryBills: number;
  reservationGuests: number;
  reservationCount: number;
  onlineCount: number;
  onlineValue: number;
  onlinePending: number;
  memberBills: number;
  extraDiscount: number;
  extraDiscountBills: number;
  // Display-currency converted values for charts
  revDisp: number;
  expDisp: number;
  profitDisp: number;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
  }>;
  valueFormatter: (v: number, dataKey?: string) => string;
}

const CafeChartTooltip: React.FC<CustomTooltipProps> = ({
  active,
  label,
  payload,
  valueFormatter,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white/98 border border-[#D9D1C2] rounded-xl shadow-lg px-3.5 py-2.5 text-xs min-w-[170px]">
      {label && <div className="font-bold text-[#1A241E] pb-1.5 mb-1.5 border-b border-[#EFE9DD]">{label}</div>}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.dataKey || idx}`} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[#4B554E]">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: entry.color || '#14532D' }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-mono-num font-bold text-[#1A241E]">
              {valueFormatter(Number(entry.value) || 0, entry.dataKey)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

interface DeltaBadgeProps {
  current: number;
  previous: number;
  invertGood?: boolean;
  vsLabel: string;
}

const DeltaBadge: React.FC<DeltaBadgeProps> = ({ current, previous, invertGood = false, vsLabel }) => {
  const { pct, direction } = calcDeltaPct(current, previous);
  if (direction === 'flat') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono-num font-semibold text-[#6B756D]">
        <Minus className="w-3 h-3" />
        0% <span className="font-sans font-normal text-[#8C8476] ml-0.5">{vsLabel}</span>
      </span>
    );
  }
  const isGood = invertGood ? direction === 'down' : direction === 'up';
  const colorCls = isGood ? 'text-[#14532D]' : 'text-[#991B1B]';
  const Icon = direction === 'up' ? ArrowUpRight : ArrowDownRight;
  const pctStr = pct === null ? '' : `${direction === 'up' ? '+' : ''}${Math.round(pct)}%`;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-mono-num font-bold ${colorCls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      {pctStr}
      <span className="font-sans font-normal text-[#6B756D] ml-0.5">{vsLabel}</span>
    </span>
  );
};

export const DashboardView: React.FC = () => {
  const {
    language,
    activeBranchId,
    branches,
    orders,
    onlineOrders,
    expenses,
    payments,
    reservations,
    tables,
    members,
    ingredients,
    settings,
    displayCurrency,
    hasPermission,
  } = useCafe();

  const todayStr = useMemo(() => getTodayStr(), []);
  const [granularity, setGranularity] = useState<Granularity>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedMonth, setSelectedMonth] = useState<string>(todayStr.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState<string>(todayStr.slice(0, 4));
  const [dailyWindow, setDailyWindow] = useState<DailyWindow>(14);
  const [chartMode, setChartMode] = useState<ChartMode>('bar');
  const [mixMode, setMixMode] = useState<MixMode>('channel');
  const [onlyActiveRows, setOnlyActiveRows] = useState<boolean>(false);
  const [showAllLowStock, setShowAllLowStock] = useState<boolean>(false);

  const rates = settings?.exchangeRates || DEFAULT_EXCHANGE_RATES;
  const baseCurrency = settings?.baseCurrency || 'LAK';
  const canExport = hasPermission('dashboard', 'export');

  const toDisp = (amt: number) => convertFromBase(amt, displayCurrency, rates, baseCurrency);
  const formatDisp = (amt: number) => formatMoney(toDisp(amt), displayCurrency);
  const formatDispRaw = (dispAmt: number) => formatMoney(dispAmt, displayCurrency);

  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const branchLabel = activeBranch
    ? language === 'lo'
      ? activeBranch.nameLo
      : activeBranch.name
    : '';

  // Branch-scoped normalized records
  const branchOrders = useMemo(
    () =>
      orders
        .filter((o) => o.branchId === activeBranchId && o.status !== 'cancelled')
        .map((o) => {
          const ms = o.openedAtMs || timestampToMs(o.createdAt);
          const dateKey = ms > 0 ? formatDateYYYYMMDD(ms) : '';
          const hour = ms > 0 ? new Date(ms).getHours() : 0;
          return { raw: o, ms, dateKey, hour };
        }),
    [orders, activeBranchId]
  );

  const orderIdSet = useMemo(() => new Set(branchOrders.map((x) => x.raw.id)), [branchOrders]);

  const branchOnlineOrders = useMemo(
    () =>
      onlineOrders
        .filter((oo) => oo.branchId === activeBranchId && oo.status !== 'cancelled')
        .map((oo) => {
          const ms = timestampToMs(oo.createdAt);
          const dateKey = ms > 0 ? formatDateYYYYMMDD(ms) : '';
          const hour = ms > 0 ? new Date(ms).getHours() : 0;
          const isLinkedToPos = Boolean(oo.linkedOrderId && orderIdSet.has(oo.linkedOrderId));
          return { raw: oo, ms, dateKey, hour, isLinkedToPos };
        }),
    [onlineOrders, activeBranchId, orderIdSet]
  );

  const branchExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.branchId === activeBranchId)
        .map((e) => ({
          raw: e,
          dateKey: normalizeDateKey(e.createdAt, e.paidDate),
        })),
    [expenses, activeBranchId]
  );

  const branchPayments = useMemo(
    () =>
      payments
        .filter((p) => p.branchId === activeBranchId && p.status === 'verified')
        .map((p) => ({
          raw: p,
          dateKey: normalizeDateKey(p.createdAt),
        })),
    [payments, activeBranchId]
  );

  const branchReservations = useMemo(
    () =>
      reservations.filter(
        (r) => r.branchId === activeBranchId && r.status !== 'cancelled'
      ),
    [reservations, activeBranchId]
  );

  // Live tables snapshot
  const liveTableStats = useMemo(() => {
    const bt = tables.filter((t) => t.branchId === activeBranchId);
    const occupied = bt.filter((t) => t.status === 'occupied');
    const seatedGuests = occupied.reduce(
      (s, t) => s + (t.actualGuests && t.actualGuests > 0 ? t.actualGuests : 1),
      0
    );
    return { totalTables: bt.length, occupiedTables: occupied.length, seatedGuests };
  }, [tables, activeBranchId]);

  // Low-stock & out-of-stock ingredient alerts for active branch
  const lowStockAlerts = useMemo(() => {
    return ingredients
      .map((ing) => {
        const qty = ing.branchStocks?.[activeBranchId] ?? 0;
        const min = ing.minStock || 0;
        const isOut = qty <= 0 || ing.kitchenStatus === 'out';
        const isLow = !isOut && (qty <= min || ing.kitchenStatus === 'low');
        if (!isOut && !isLow) return null;
        const targetBase = Math.max(min * 2, min + 1);
        const factor = Math.max(1, ing.conversionFactor || 1);
        const suggestedPurchaseQty = Math.max(1, Math.ceil((targetBase - qty) / factor));
        return {
          ing,
          qty,
          min,
          isOut,
          ratio: qty / Math.max(1, min),
          suggestedPurchaseQty,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => {
        if (a.isOut !== b.isOut) return a.isOut ? -1 : 1;
        return a.ratio - b.ratio;
      });
  }, [ingredients, activeBranchId]);

  const outStockCount = useMemo(
    () => lowStockAlerts.filter((x) => x.isOut).length,
    [lowStockAlerts]
  );

  // Available years for selector
  const availableYears = useMemo(() => {
    const set = new Set<string>([todayStr.slice(0, 4), selectedYear]);
    const curY = Number(todayStr.slice(0, 4)) || 2026;
    set.add(String(curY - 1));
    set.add(String(curY - 2));
    for (const o of branchOrders) if (o.dateKey) set.add(o.dateKey.slice(0, 4));
    for (const e of branchExpenses) if (e.dateKey) set.add(e.dateKey.slice(0, 4));
    for (const oo of branchOnlineOrders) if (oo.dateKey) set.add(oo.dateKey.slice(0, 4));
    return Array.from(set).sort((a, b) => Number(a) - Number(b));
  }, [todayStr, selectedYear, branchOrders, branchExpenses, branchOnlineOrders]);

  // Helper: aggregate bucket for any prefix match ('YYYY-MM-DD', 'YYYY-MM', or 'YYYY')
  const buildBucket = (key: string, label: string, fullLabel: string): PeriodBucket => {
    let revenue = 0;
    let cogs = 0;
    let paidBills = 0;
    let totalBills = 0;
    let guests = 0;
    let dineInBills = 0;
    let takeawayBills = 0;
    let deliveryBills = 0;
    let memberBills = 0;
    let extraDiscount = 0;
    let extraDiscountBills = 0;

    for (const { raw: o, dateKey } of branchOrders) {
      if (!dateKey.startsWith(key)) continue;
      totalBills += 1;
      if (o.orderType === 'dine_in') {
        dineInBills += 1;
        guests += o.guestCount && o.guestCount > 0 ? o.guestCount : 1;
      } else if (o.orderType === 'takeaway') {
        takeawayBills += 1;
        guests += o.guestCount && o.guestCount > 0 ? o.guestCount : 1;
      } else {
        deliveryBills += 1;
        if (o.guestCount && o.guestCount > 0) guests += o.guestCount;
      }
      if (o.paymentStatus === 'paid') {
        paidBills += 1;
        revenue += o.netTotal || 0;
        cogs += o.cogsCost || 0;
        if (o.memberId) memberBills += 1;
        const disc = Math.max(0, o.discountAmount || 0);
        extraDiscount += disc;
        if (disc > 0) extraDiscountBills += 1;
      }
    }

    let onlineCount = 0;
    let onlineValue = 0;
    let onlinePending = 0;
    for (const { raw: oo, dateKey, isLinkedToPos } of branchOnlineOrders) {
      if (!dateKey.startsWith(key)) continue;
      onlineCount += 1;
      onlineValue += oo.netTotal || 0;
      if (oo.status !== 'completed' || oo.paymentStatus !== 'verified') {
        onlinePending += 1;
      }
      // Include verified standalone online order revenue only when not already linked to a POS order
      if (!isLinkedToPos && oo.paymentStatus === 'verified') {
        revenue += oo.netTotal || 0;
        paidBills += 1;
      }
    }

    let expenseSum = 0;
    for (const { raw: e, dateKey } of branchExpenses) {
      if (!dateKey.startsWith(key)) continue;
      expenseSum += e.baseAmount || 0;
    }

    let reservationCount = 0;
    let reservationGuests = 0;
    for (const r of branchReservations) {
      if (!r.date.startsWith(key)) continue;
      reservationCount += 1;
      reservationGuests += r.guests || 0;
    }

    const cashDiff = revenue - expenseSum;
    const netProfit = revenue - cogs - expenseSum;
    const marginPct = revenue > 0 ? Math.round((netProfit / revenue) * 100) : 0;

    return {
      key,
      label,
      fullLabel,
      revenue,
      cogs,
      expenses: expenseSum,
      cashDiff,
      netProfit,
      marginPct,
      paidBills,
      totalBills,
      guests,
      dineInBills,
      takeawayBills,
      deliveryBills,
      reservationGuests,
      reservationCount,
      onlineCount,
      onlineValue,
      onlinePending,
      memberBills,
      extraDiscount,
      extraDiscountBills,
      revDisp: toDisp(revenue),
      expDisp: toDisp(expenseSum),
      profitDisp: toDisp(netProfit),
    };
  };

  // Current & previous period keys
  const activeKey =
    granularity === 'daily'
      ? selectedDate
      : granularity === 'monthly'
        ? selectedMonth
        : selectedYear;

  const prevKey =
    granularity === 'daily'
      ? addDaysYMD(selectedDate, -1)
      : granularity === 'monthly'
        ? addMonthsYM(selectedMonth, -1)
        : String((Number(selectedYear) || 2026) - 1);

  const activePeriodLabel =
    granularity === 'daily'
      ? formatFullDayLabel(selectedDate, language)
      : granularity === 'monthly'
        ? formatMonthLabel(selectedMonth, language)
        : `${tr(language, 'ປີ', 'Year')} ${selectedYear}`;

  const vsPrevLabel =
    granularity === 'daily'
      ? tr(language, 'ທຽບມື້ວານ', 'vs yesterday')
      : granularity === 'monthly'
        ? tr(language, 'ທຽບເດືອນກ່ອນ', 'vs last mo.')
        : tr(language, 'ທຽບປີກ່ອນ', 'vs last yr.');

  const currentBucket = useMemo(
    () => buildBucket(activeKey, activePeriodLabel, activePeriodLabel),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeKey, activePeriodLabel, branchOrders, branchOnlineOrders, branchExpenses, branchReservations, displayCurrency, rates, baseCurrency]
  );

  const prevBucket = useMemo(
    () => buildBucket(prevKey, prevKey, prevKey),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prevKey, branchOrders, branchOnlineOrders, branchExpenses, branchReservations, displayCurrency, rates, baseCurrency]
  );

  // Comparison series (Daily N days / Monthly 12 months / Yearly multi-year)
  const seriesBuckets = useMemo(() => {
    const out: PeriodBucket[] = [];
    if (granularity === 'daily') {
      for (let i = dailyWindow - 1; i >= 0; i--) {
        const ymd = addDaysYMD(selectedDate, -i);
        out.push(buildBucket(ymd, formatShortDay(ymd), formatFullDayLabel(ymd, language)));
      }
    } else if (granularity === 'monthly') {
      const y = selectedMonth.slice(0, 4);
      for (let m = 1; m <= 12; m++) {
        const ym = `${y}-${pad2(m)}`;
        const shortM = language === 'lo' ? MONTH_SHORT_LO[m - 1] : MONTH_SHORT_EN[m - 1];
        out.push(buildBucket(ym, shortM, `${shortM} ${y}`));
      }
    } else {
      for (const y of availableYears) {
        out.push(buildBucket(y, y, `${tr(language, 'ປີ', 'Year')} ${y}`));
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    granularity,
    dailyWindow,
    selectedDate,
    selectedMonth,
    availableYears,
    language,
    branchOrders,
    branchOnlineOrders,
    branchExpenses,
    branchReservations,
    displayCurrency,
    rates,
    baseCurrency,
  ]);

  // Totals across the visible series table
  const seriesTotals = useMemo(() => {
    const t = seriesBuckets.reduce(
      (acc, b) => {
        acc.revenue += b.revenue;
        acc.cogs += b.cogs;
        acc.expenses += b.expenses;
        acc.paidBills += b.paidBills;
        acc.guests += b.guests;
        acc.onlineCount += b.onlineCount;
        acc.onlineValue += b.onlineValue;
        acc.extraDiscount += b.extraDiscount;
        acc.extraDiscountBills += b.extraDiscountBills;
        return acc;
      },
      {
        revenue: 0,
        cogs: 0,
        expenses: 0,
        paidBills: 0,
        guests: 0,
        onlineCount: 0,
        onlineValue: 0,
        extraDiscount: 0,
        extraDiscountBills: 0,
      }
    );
    const cashDiff = t.revenue - t.expenses;
    const netProfit = t.revenue - t.cogs - t.expenses;
    const marginPct = t.revenue > 0 ? Math.round((netProfit / t.revenue) * 100) : 0;
    return { ...t, cashDiff, netProfit, marginPct };
  }, [seriesBuckets]);

  // Hourly breakdown for Daily mode (when user selects Hourly chart)
  const hourlySeries = useMemo(() => {
    const hours = Array.from({ length: 17 }, (_, i) => i + 6); // 06:00 -> 22:00
    const map = new Map<number, { rev: number; bills: number; guests: number; online: number }>();
    for (const h of hours) map.set(h, { rev: 0, bills: 0, guests: 0, online: 0 });
    for (const { raw: o, dateKey, hour } of branchOrders) {
      if (dateKey !== selectedDate) continue;
      const clamped = Math.max(6, Math.min(22, hour));
      const row = map.get(clamped)!;
      row.guests += o.guestCount && o.guestCount > 0 ? o.guestCount : o.orderType === 'delivery' ? 0 : 1;
      if (o.paymentStatus === 'paid') {
        row.rev += o.netTotal || 0;
        row.bills += 1;
      }
    }
    for (const { raw: oo, dateKey, hour, isLinkedToPos } of branchOnlineOrders) {
      if (dateKey !== selectedDate) continue;
      const clamped = Math.max(6, Math.min(22, hour));
      const row = map.get(clamped)!;
      row.online += 1;
      if (!isLinkedToPos && oo.paymentStatus === 'verified') {
        row.rev += oo.netTotal || 0;
      }
    }
    return hours.map((h) => {
      const r = map.get(h)!;
      return {
        label: `${pad2(h)}:00`,
        revDisp: toDisp(r.rev),
        guests: r.guests,
        online: r.online,
        bills: r.bills,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchOrders, branchOnlineOrders, selectedDate, displayCurrency, rates, baseCurrency]);

  // Channel & Payment breakdown for active period
  const channelMix = useMemo(() => {
    let dineIn = 0;
    let takeaway = 0;
    let delivery = 0;
    let online = 0;

    for (const { raw: o, dateKey } of branchOrders) {
      if (!dateKey.startsWith(activeKey) || o.paymentStatus !== 'paid') continue;
      if (o.source === 'online') online += o.netTotal || 0;
      else if (o.orderType === 'dine_in') dineIn += o.netTotal || 0;
      else if (o.orderType === 'takeaway') takeaway += o.netTotal || 0;
      else delivery += o.netTotal || 0;
    }
    for (const { raw: oo, dateKey, isLinkedToPos } of branchOnlineOrders) {
      if (!dateKey.startsWith(activeKey) || isLinkedToPos || oo.paymentStatus !== 'verified') continue;
      online += oo.netTotal || 0;
    }

    return [
      { key: 'dine_in', name: tr(language, 'ນັ່ງຮ້ານ (Dine-in)', 'Dine-in'), value: dineIn, disp: toDisp(dineIn), color: '#14532D' },
      { key: 'takeaway', name: tr(language, 'ສັ່ງກັບບ້ານ', 'Takeaway'), value: takeaway, disp: toDisp(takeaway), color: '#B45309' },
      { key: 'delivery', name: tr(language, 'ຈັດສົ່ງ (POS)', 'Delivery (POS)'), value: delivery, disp: toDisp(delivery), color: '#1E3A5F' },
      { key: 'online', name: tr(language, 'ອໍເດີ້ອອນລາຍ', 'Online Store'), value: online, disp: toDisp(online), color: '#0F766E' },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchOrders, branchOnlineOrders, activeKey, language, displayCurrency, rates, baseCurrency]);

  const paymentMix = useMemo(() => {
    let cash = 0;
    let qr = 0;
    let bank = 0;
    for (const { raw: p, dateKey } of branchPayments) {
      if (!dateKey.startsWith(activeKey)) continue;
      if (p.method === 'cash') cash += p.baseAmount || 0;
      else if (p.method === 'qr') qr += p.baseAmount || 0;
      else bank += p.baseAmount || 0;
    }
    return [
      { key: 'cash', name: tr(language, 'ເງິນສົດ', 'Cash'), value: cash, disp: toDisp(cash), color: '#14532D' },
      { key: 'qr', name: tr(language, 'ສະແກນ QR', 'QR Pay'), value: qr, disp: toDisp(qr), color: '#B45309' },
      { key: 'bank', name: tr(language, 'ໂອນທະນາຄານ', 'Bank Transfer'), value: bank, disp: toDisp(bank), color: '#1E3A5F' },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchPayments, activeKey, language, displayCurrency, rates, baseCurrency]);

  const activeMixData = mixMode === 'channel' ? channelMix : paymentMix;
  const activeMixTotal = activeMixData.reduce((s, x) => s + x.value, 0);

  // Expense category breakdown for active period
  const expenseBreakdown = useMemo(() => {
    const totals = new Map<ExpenseCategory, number>();
    for (const { raw: e, dateKey } of branchExpenses) {
      if (!dateKey.startsWith(activeKey)) continue;
      totals.set(e.category, (totals.get(e.category) || 0) + (e.baseAmount || 0));
    }
    return (Object.keys(EXPENSE_META) as ExpenseCategory[])
      .map((cat) => {
        const val = totals.get(cat) || 0;
        const meta = EXPENSE_META[cat];
        return {
          key: cat,
          name: language === 'lo' ? meta.lo : meta.en,
          color: meta.color,
          value: val,
          disp: toDisp(val),
        };
      })
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchExpenses, activeKey, language, displayCurrency, rates, baseCurrency]);

  // Top selling items (scoped to selected period; also computes all-time fallback indicator)
  const topItems = useMemo(() => {
    const map = new Map<string, { name: string; nameLo: string; qty: number; rev: number }>();
    for (const { raw: o, dateKey } of branchOrders) {
      if (!dateKey.startsWith(activeKey) || o.paymentStatus !== 'paid') continue;
      for (const item of o.items) {
        const cur = map.get(item.productId) || {
          name: item.name,
          nameLo: item.nameLo,
          qty: 0,
          rev: 0,
        };
        cur.qty += item.qty;
        cur.rev += item.lineTotal;
        map.set(item.productId, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.rev - a.rev)
      .slice(0, 7);
  }, [branchOrders, activeKey]);

  const maxTopRev = topItems[0]?.rev || 1;

  // Recent bills in selected period
  const periodRecentBills = useMemo(
    () =>
      branchOrders
        .filter((x) => x.dateKey.startsWith(activeKey))
        .slice()
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 7),
    [branchOrders, activeKey]
  );

  // Ratio bar numbers for Income vs Expense block
  const revExpCombined = currentBucket.revenue + currentBucket.expenses;
  const revSharePct = revExpCombined > 0 ? Math.round((currentBucket.revenue / revExpCombined) * 100) : 0;
  const expSharePct = revExpCombined > 0 ? 100 - revSharePct : 0;
  const avgTicket =
    currentBucket.paidBills > 0 ? currentBucket.revenue / currentBucket.paidBills : 0;
  const onlineRevShare =
    currentBucket.revenue > 0
      ? Math.min(100, Math.round((currentBucket.onlineValue / currentBucket.revenue) * 100))
      : 0;

  // Navigation helpers
  const stepPeriod = (delta: number) => {
    if (granularity === 'daily') {
      setSelectedDate((d) => addDaysYMD(d, delta));
    } else if (granularity === 'monthly') {
      setSelectedMonth((m) => addMonthsYM(m, delta));
    } else {
      setSelectedYear((y) => String((Number(y) || 2026) + delta));
    }
  };

  const jumpToCurrent = () => {
    if (granularity === 'daily') setSelectedDate(todayStr);
    else if (granularity === 'monthly') setSelectedMonth(todayStr.slice(0, 7));
    else setSelectedYear(todayStr.slice(0, 4));
  };

  const handleGranularityChange = (g: Granularity) => {
    setGranularity(g);
    if (g !== 'daily' && chartMode === 'hourly') {
      setChartMode('bar');
    }
  };

  const visibleTableRows = useMemo(() => {
    const base = granularity === 'daily' ? seriesBuckets.slice().reverse() : seriesBuckets;
    if (!onlyActiveRows) return base;
    return base.filter(
      (b) =>
        b.revenue > 0 ||
        b.expenses > 0 ||
        b.paidBills > 0 ||
        b.onlineCount > 0 ||
        b.guests > 0 ||
        b.key === activeKey
    );
  }, [seriesBuckets, granularity, onlyActiveRows, activeKey]);

  const handleExportCsv = () => {
    const headers = [
      tr(language, 'ຊ່ວງເວລາ', 'Period'),
      tr(language, 'ແຂກເຂົ້າ', 'Guests'),
      tr(language, 'ບິນຊຳລະແລ້ວ', 'Paid Bills'),
      tr(language, 'ອໍເດີ້ອອນລາຍ', 'Online Orders'),
      `${tr(language, 'ສ່ວນຕ່າງສ່ວນຫຼຸດເພີ່ມ', 'Extra Discount Variance')} (${displayCurrency})`,
      `${tr(language, 'ລາຍຮັບ', 'Revenue')} (${displayCurrency})`,
      `${tr(language, 'ຕົ້ນທຶນ COGS', 'COGS')} (${displayCurrency})`,
      `${tr(language, 'ລາຍຈ່າຍ', 'Expenses')} (${displayCurrency})`,
      `${tr(language, 'ສ່ວນຕ່າງ ຮັບ-ຈ່າຍ', 'Cashflow Diff')} (${displayCurrency})`,
      `${tr(language, 'ກຳໄລສຸດທິ', 'Net Profit')} (${displayCurrency})`,
      tr(language, 'ອັດຕາກຳໄລ (%)', 'Margin (%)'),
    ];
    const rows = seriesBuckets.map((b) => [
      b.key,
      b.guests,
      b.paidBills,
      b.onlineCount,
      Math.round(toDisp(b.extraDiscount)),
      Math.round(toDisp(b.revenue)),
      Math.round(toDisp(b.cogs)),
      Math.round(toDisp(b.expenses)),
      Math.round(toDisp(b.cashDiff)),
      Math.round(toDisp(b.netProfit)),
      `${b.marginPct}%`,
    ]);
    rows.push([
      tr(language, 'ລວມທັງໝົດ', 'TOTAL'),
      seriesTotals.guests,
      seriesTotals.paidBills,
      seriesTotals.onlineCount,
      Math.round(toDisp(seriesTotals.extraDiscount)),
      Math.round(toDisp(seriesTotals.revenue)),
      Math.round(toDisp(seriesTotals.cogs)),
      Math.round(toDisp(seriesTotals.expenses)),
      Math.round(toDisp(seriesTotals.cashDiff)),
      Math.round(toDisp(seriesTotals.netProfit)),
      `${seriesTotals.marginPct}%`,
    ]);
    downloadCsv(`report-${granularity}-${activeKey}.csv`, headers, rows);
  };

  const chartTitle =
    chartMode === 'hourly' && granularity === 'daily'
      ? tr(
          language,
          `ຍອດຂາຍ & ແຂກເຂົ້າ ລາຍຊົ່ວໂມງ (${activePeriodLabel})`,
          `Hourly Sales & Guests (${activePeriodLabel})`
        )
      : granularity === 'daily'
        ? tr(
            language,
            `ປຽບທຽບ ລາຍຮັບ − ລາຍຈ່າຍ ລາຍວັນ (${dailyWindow} ວັນ)`,
            `Daily Income vs Expenses (${dailyWindow} days)`
          )
        : granularity === 'monthly'
          ? tr(
              language,
              `ປຽບທຽບ ລາຍຮັບ − ລາຍຈ່າຍ ລາຍເດືອນ (ປີ ${selectedMonth.slice(0, 4)})`,
              `Monthly Income vs Expenses (${selectedMonth.slice(0, 4)})`
            )
          : tr(language, 'ປຽບທຽບ ລາຍຮັບ − ລາຍຈ່າຍ ລາຍປີ', 'Yearly Income vs Expenses');

  return (
    <div className="space-y-5">
      {/* Top Header & Period Switcher Toolbar */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-nowrap items-center justify-between gap-4 overflow-x-auto no-scrollbar">
        <div className="min-w-0 shrink-0">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <h1 className="text-lg sm:text-xl font-bold text-[#1A241E] tracking-tight">
              {tr(language, 'ພາບລວມ & ລາຍງານຮັບ−ຈ່າຍ', 'Financial Overview & Reports')}
            </h1>
            {branchLabel && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] text-[#3E4740]">
                {branchLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-[#6B756D] mt-0.5 whitespace-nowrap">
            {tr(
              language,
              `ກຳລັງສະແດງຂໍ້ມູນ: ${activePeriodLabel} · ສະກຸນເງິນ ${displayCurrency}`,
              `Showing period: ${activePeriodLabel} · Currency ${displayCurrency}`
            )}
          </p>
        </div>

        <div className="flex flex-nowrap items-center gap-2 shrink-0">
          {/* Granularity Segmented Control */}
          <div className="inline-flex rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] p-1 shrink-0">
            {(
              [
                { id: 'daily', lo: 'ລາຍວັນ', en: 'Daily' },
                { id: 'monthly', lo: 'ລາຍເດືອນ', en: 'Monthly' },
                { id: 'yearly', lo: 'ລາຍປີ', en: 'Yearly' },
              ] as Array<{ id: Granularity; lo: string; en: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleGranularityChange(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  granularity === tab.id
                    ? 'bg-[#14532D] text-white shadow-xs'
                    : 'text-[#4B554E] hover:text-[#1A241E]'
                }`}
              >
                {language === 'lo' ? tab.lo : tab.en}
              </button>
            ))}
          </div>

          {/* Date / Month / Year Stepper */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] px-1.5 py-1 shrink-0">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              className="p-1 rounded-lg hover:bg-white text-[#3E4740] cursor-pointer"
              aria-label="Previous period"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <Calendar className="w-3.5 h-3.5 text-[#14532D] ml-0.5 shrink-0" />
            {granularity === 'daily' && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="bg-transparent text-xs font-mono-num font-bold text-[#1A241E] px-1 py-0.5 focus:outline-none cursor-pointer"
              />
            )}
            {granularity === 'monthly' && (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="bg-transparent text-xs font-mono-num font-bold text-[#1A241E] px-1 py-0.5 focus:outline-none cursor-pointer"
              />
            )}
            {granularity === 'yearly' && (
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="bg-transparent text-xs font-mono-num font-bold text-[#1A241E] px-1.5 py-0.5 focus:outline-none cursor-pointer"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => stepPeriod(1)}
              className="p-1 rounded-lg hover:bg-white text-[#3E4740] cursor-pointer"
              aria-label="Next period"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={jumpToCurrent}
            className="px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white hover:bg-[#FAF7F2] text-xs font-bold text-[#14532D] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {granularity === 'daily'
              ? tr(language, 'ມື້ນີ້', 'Today')
              : granularity === 'monthly'
                ? tr(language, 'ເດືອນນີ້', 'This Mo.')
                : tr(language, 'ປີນີ້', 'This Yr.')}
          </button>

          {canExport && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1A241E] hover:bg-[#2A372F] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          )}
        </div>
      </div>

      {/* 6 Bento KPI Blocks */}
      <div className="grid grid-cols-3 gap-4">
        {/* Block 1: Total Revenue */}
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#5C665E]">
                {tr(language, 'ລາຍຮັບລວມ', 'Total Revenue')}
              </div>
              <div className="font-mono-num text-2xl sm:text-[26px] font-bold text-[#14532D] mt-1 leading-tight">
                {formatDisp(currentBucket.revenue)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-[#14532D] shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="space-y-1.5 pt-2.5 border-t border-[#F0EAE0]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DeltaBadge
                current={currentBucket.revenue}
                previous={prevBucket.revenue}
                vsLabel={vsPrevLabel}
              />
              <span className="font-mono-num text-[11px] text-[#5C665E]">
                {currentBucket.paidBills} {tr(language, 'ບິນ', 'bills')} ·{' '}
                {tr(language, 'ກ່ອນ:', 'Prev:')} {formatDisp(prevBucket.revenue)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num bg-amber-50/75 border border-amber-200/80 rounded-lg px-2 py-1">
              <span className="font-sans font-semibold text-[#92400E]">
                {tr(language, 'ສ່ວນຕ່າງສ່ວນຫຼຸດເພີ່ມ:', 'Extra Discount Variance:')}
              </span>
              <span className="font-bold text-[#B45309]">
                -{formatDisp(currentBucket.extraDiscount)}{' '}
                <span className="font-normal text-[#6B756D]">
                  ({currentBucket.extraDiscountBills} {tr(language, 'ບິນ', 'bills')})
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Block 2: Total Expenses */}
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#5C665E]">
                {tr(language, 'ລາຍຈ່າຍດຳເນີນງານ', 'Operating Expenses')}
              </div>
              <div className="font-mono-num text-2xl sm:text-[26px] font-bold text-[#991B1B] mt-1 leading-tight">
                {formatDisp(currentBucket.expenses)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200/80 flex items-center justify-center text-[#991B1B] shrink-0">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#F0EAE0]">
            <DeltaBadge
              current={currentBucket.expenses}
              previous={prevBucket.expenses}
              invertGood
              vsLabel={vsPrevLabel}
            />
            <span className="font-mono-num text-[11px] text-[#5C665E]">
              COGS: {formatDisp(currentBucket.cogs)}
            </span>
          </div>
        </div>

        {/* Block 3: Net Profit */}
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#5C665E]">
                <span>{tr(language, 'ກຳໄລສຸດທິ (ຫັກ COGS & ຈ່າຍ)', 'Net Profit (after COGS)')}</span>
              </div>
              <div
                className={`font-mono-num text-2xl sm:text-[26px] font-bold mt-1 leading-tight ${
                  currentBucket.netProfit >= 0 ? 'text-[#1A241E]' : 'text-[#991B1B]'
                }`}
              >
                {currentBucket.netProfit > 0 ? '+' : ''}
                {formatDisp(currentBucket.netProfit)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-[#B45309] shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#F0EAE0]">
            <DeltaBadge
              current={currentBucket.netProfit}
              previous={prevBucket.netProfit}
              vsLabel={vsPrevLabel}
            />
            <span className="font-mono-num text-[11px] font-bold text-[#92400E]">
              {tr(language, 'ອັດຕາກຳໄລ', 'Margin')} {currentBucket.marginPct}%
            </span>
          </div>
        </div>

        {/* Block 4: Guests & Traffic */}
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#5C665E]">
                {tr(language, 'ແຂກເຂົ້າຮ້ານ', 'Guest Traffic')}
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono-num text-2xl sm:text-[26px] font-bold text-[#1E3A5F] leading-tight">
                  {currentBucket.guests.toLocaleString()}
                </span>
                <span className="text-xs font-semibold text-[#5C665E]">
                  {tr(language, 'ຄົນ', 'guests')}
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#1E3A5F] shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#F0EAE0] text-[11px]">
            <div>
              <div className="text-[#6B756D]">{tr(language, 'ນັ່ງຮ້ານ', 'Dine-in')}</div>
              <div className="font-mono-num font-bold text-[#1A241E]">
                {currentBucket.dineInBills} {tr(language, 'ບິນ', 'bills')}
              </div>
            </div>
            <div>
              <div className="text-[#6B756D]">{tr(language, 'ຈອງໂຕະ', 'Booked')}</div>
              <div className="font-mono-num font-bold text-[#1A241E]">
                {currentBucket.reservationGuests} {tr(language, 'ຄົນ', 'ppl')}
              </div>
            </div>
            <div>
              <div className="text-[#6B756D]">{tr(language, 'ນັ່ງຢູ່ຕອນນີ້', 'Seated now')}</div>
              <div className="font-mono-num font-bold text-[#14532D]">
                {liveTableStats.seatedGuests} ({liveTableStats.occupiedTables}/{liveTableStats.totalTables})
              </div>
            </div>
          </div>
        </div>

        {/* Block 5: Online Orders */}
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#5C665E]">
                {tr(language, 'ອໍເດີ້ອອນລາຍ', 'Online Orders')}
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono-num text-2xl sm:text-[26px] font-bold text-[#0F766E] leading-tight">
                  {currentBucket.onlineCount.toLocaleString()}
                </span>
                <span className="text-xs font-semibold text-[#5C665E]">
                  {tr(language, 'ອໍເດີ້', 'orders')}
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200/80 flex items-center justify-center text-[#0F766E] shrink-0">
              <Globe className="w-5 h-5" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#F0EAE0] text-[11px]">
            <span className="font-mono-num font-bold text-[#1A241E]">
              {formatDisp(currentBucket.onlineValue)}
              <span className="text-[#6B756D] font-normal ml-1">({onlineRevShare}%)</span>
            </span>
            <span className="font-mono-num">
              {currentBucket.onlinePending > 0 ? (
                <span className="font-bold text-[#B45309]">
                  {currentBucket.onlinePending} {tr(language, 'ກຳລັງດຳເນີນ', 'active')}
                </span>
              ) : (
                <DeltaBadge
                  current={currentBucket.onlineCount}
                  previous={prevBucket.onlineCount}
                  vsLabel={vsPrevLabel}
                />
              )}
            </span>
          </div>
        </div>

        {/* Block 6: Income vs Expense Direct Comparison */}
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#5C665E]">
                {tr(language, 'ສົມທຽບ ຮັບ − ຈ່າຍ (ກະແສເງິນ)', 'Income vs Expense (Cashflow)')}
              </div>
              <div
                className={`font-mono-num text-2xl sm:text-[26px] font-bold mt-1 leading-tight ${
                  currentBucket.cashDiff >= 0 ? 'text-[#14532D]' : 'text-[#991B1B]'
                }`}
              >
                {currentBucket.cashDiff > 0 ? '+' : ''}
                {formatDisp(currentBucket.cashDiff)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] flex items-center justify-center text-[#3E4740] shrink-0">
              <Scale className="w-5 h-5" />
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="w-full h-2.5 rounded-full bg-[#EFE9DD] overflow-hidden flex">
              <div
                className="h-full bg-[#14532D] transition-all duration-300"
                style={{ width: `${revSharePct}%` }}
              />
              <div
                className="h-full bg-[#DC2626] transition-all duration-300"
                style={{ width: `${expSharePct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono-num">
              <span className="font-bold text-[#14532D]">
                {tr(language, 'ຮັບ', 'In')} {revSharePct}%
              </span>
              <span className="text-[#5C665E]">
                {tr(language, 'ສະເລ່ຍ/ບິນ:', 'Avg:')} {formatDisp(avgTicket)}
              </span>
              <span className="font-bold text-[#991B1B]">
                {tr(language, 'ຈ່າຍ', 'Out')} {expSharePct}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Low-Stock Ingredient Alerts Panel */}
      {lowStockAlerts.length > 0 && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
            outStockCount > 0
              ? 'bg-red-50/50 border-red-200'
              : 'bg-amber-50/50 border-amber-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  outStockCount > 0
                    ? 'bg-red-100 text-red-700 border border-red-200'
                    : 'bg-amber-100 text-[#B45309] border border-amber-200'
                }`}
              >
                <AlertTriangle className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#1A241E] truncate">
                  {tr(
                    language,
                    'ແຈ້ງເຕືອນສະຕ໋ອກໃກ້ໝົດ / ຕ້ອງສັ່ງຊື້ເພີ່ມ',
                    'Low-Stock Alerts & Reorder Suggestions'
                  )}
                </h2>
                <p className="text-[11px] text-[#5C665E]">
                  {tr(
                    language,
                    'ກວດສອບອັດຕະໂນມັດຈາກຍອດຄົງເຫຼືອ ແລະ ຂັ້ນຕ່ຳຂອງສາຂາປັດຈຸບັນ',
                    'Auto-checked against branch stock & minimum thresholds'
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold">
              {outStockCount > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-mono-num">
                  {tr(language, 'ໝົດແລ້ວ', 'Out')} {outStockCount}
                </span>
              )}
              {lowStockAlerts.length - outStockCount > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-[#B45309] text-white font-mono-num">
                  {tr(language, 'ໃກ້ໝົດ', 'Low')} {lowStockAlerts.length - outStockCount}
                </span>
              )}
              {lowStockAlerts.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllLowStock((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#E5DFD3] text-[#3E4740] hover:bg-[#FAF7F2] cursor-pointer"
                >
                  {showAllLowStock
                    ? tr(language, 'ຫຍໍ້ລົງ', 'Show less')
                    : tr(language, `ເບິ່ງທັງໝົດ (${lowStockAlerts.length})`, `Show all (${lowStockAlerts.length})`)}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {(showAllLowStock ? lowStockAlerts : lowStockAlerts.slice(0, 6)).map(
              ({ ing, qty, min, isOut, suggestedPurchaseQty }) => (
                <div
                  key={ing.id}
                  className={`bg-white rounded-xl border p-3 flex items-start justify-between gap-2.5 text-xs ${
                    isOut ? 'border-red-200' : 'border-amber-200'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <Package className={`w-3.5 h-3.5 shrink-0 ${isOut ? 'text-red-600' : 'text-[#B45309]'}`} />
                      <span className="font-bold text-[#1A241E] truncate">
                        {language === 'lo' ? ing.nameLo : ing.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6B756D] truncate">
                      {ing.category} · <span className="font-mono-num">{ing.sku}</span>
                    </div>
                    <div className="font-mono-num text-[11px] text-[#14532D] font-semibold pt-0.5">
                      {tr(language, 'ແນະນຳສັ່ງ:', 'Reorder:')} +{suggestedPurchaseQty.toLocaleString('en-US')}{' '}
                      {ing.purchaseUnit}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        isOut ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-[#B45309]'
                      }`}
                    >
                      {isOut ? tr(language, 'ໝົດແລ້ວ', 'OUT') : tr(language, 'ໃກ້ໝົດ', 'LOW')}
                    </span>
                    <div className={`font-mono-num font-bold ${isOut ? 'text-red-600' : 'text-[#B45309]'}`}>
                      {qty.toLocaleString('en-US')} {ing.baseUnit}
                    </div>
                    <div className="font-mono-num text-[10px] text-[#6B756D]">
                      {tr(language, 'ຂັ້ນຕ່ຳ', 'Min')} {min.toLocaleString('en-US')}
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Primary Charts Row: Income vs Expense (8 cols) + Channel/Payment Mix (4 cols) */}
      <div className="dash-split-12 grid grid-cols-12 gap-5">
        {/* Main Income vs Expense Chart */}
        <div className="dash-col-8 col-span-8 bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-nowrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <BarChart3 className="w-4 h-4 text-[#14532D] shrink-0" />
              <h2 className="text-sm font-bold text-[#1A241E] truncate">{chartTitle}</h2>
            </div>

            <div className="flex flex-nowrap items-center gap-2 shrink-0">
              {granularity === 'daily' && chartMode !== 'hourly' && (
                <div className="inline-flex rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] p-0.5 text-[11px]">
                  {([7, 14, 30] as DailyWindow[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setDailyWindow(w)}
                      className={`px-2 py-1 rounded-md font-mono-num font-bold cursor-pointer ${
                        dailyWindow === w
                          ? 'bg-white text-[#14532D] border border-[#E5DFD3]'
                          : 'text-[#6B756D] hover:text-[#1A241E]'
                      }`}
                    >
                      {w}{tr(language, 'ວ', 'd')}
                    </button>
                  ))}
                </div>
              )}

              <div className="inline-flex rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setChartMode('bar')}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                    chartMode === 'bar'
                      ? 'bg-[#14532D] text-white'
                      : 'text-[#4B554E] hover:text-[#1A241E]'
                  }`}
                >
                  {tr(language, 'ແທ່ງ', 'Bar')}
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('area')}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                    chartMode === 'area'
                      ? 'bg-[#14532D] text-white'
                      : 'text-[#4B554E] hover:text-[#1A241E]'
                  }`}
                >
                  {tr(language, 'ເສັ້ນ', 'Area')}
                </button>
                {granularity === 'daily' && (
                  <button
                    type="button"
                    onClick={() => setChartMode('hourly')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                      chartMode === 'hourly'
                        ? 'bg-[#14532D] text-white'
                        : 'text-[#4B554E] hover:text-[#1A241E]'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {tr(language, 'ຊົ່ວໂມງ', 'Hourly')}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'hourly' && granularity === 'daily' ? (
                <ComposedChart data={hourlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE9DD" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B756D' }} axisLine={false} tickLine={false} />
                  <YAxis
                    yAxisId="left"
                    tickFormatter={compactAxisNum}
                    tick={{ fontSize: 11, fill: '#6B756D' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#1E3A5F' }}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip
                    content={
                      <CafeChartTooltip
                        valueFormatter={(v, key) =>
                          key === 'revDisp'
                            ? formatDispRaw(v)
                            : `${Math.round(v)} ${tr(language, 'ຄົນ/ອໍເດີ້', '')}`
                        }
                      />
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    yAxisId="left"
                    dataKey="revDisp"
                    name={tr(language, 'ລາຍຮັບ', 'Revenue')}
                    fill="#14532D"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="guests"
                    name={tr(language, 'ແຂກເຂົ້າ', 'Guests')}
                    stroke="#1E3A5F"
                    strokeWidth={2.2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="online"
                    name={tr(language, 'ອອນລາຍ', 'Online')}
                    stroke="#0F766E"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                  />
                </ComposedChart>
              ) : chartMode === 'area' ? (
                <AreaChart data={seriesBuckets} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#14532D" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#14532D" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#DC2626" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#DC2626" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE9DD" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B756D' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={compactAxisNum}
                    tick={{ fontSize: 11, fill: '#6B756D' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip content={<CafeChartTooltip valueFormatter={(v) => formatDispRaw(v)} />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area
                    type="monotone"
                    dataKey="revDisp"
                    name={tr(language, 'ລາຍຮັບ', 'Revenue')}
                    stroke="#14532D"
                    strokeWidth={2.2}
                    fill="url(#revGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="expDisp"
                    name={tr(language, 'ລາຍຈ່າຍ', 'Expenses')}
                    stroke="#DC2626"
                    strokeWidth={2}
                    fill="url(#expGrad)"
                  />
                  <Line
                    type="monotone"
                    dataKey="profitDisp"
                    name={tr(language, 'ກຳໄລສຸດທິ', 'Net Profit')}
                    stroke="#B45309"
                    strokeWidth={2}
                    dot={false}
                  />
                </AreaChart>
              ) : (
                <ComposedChart data={seriesBuckets} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE9DD" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B756D' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={compactAxisNum}
                    tick={{ fontSize: 11, fill: '#6B756D' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip content={<CafeChartTooltip valueFormatter={(v) => formatDispRaw(v)} />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="revDisp"
                    name={tr(language, 'ລາຍຮັບ', 'Revenue')}
                    fill="#14532D"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="expDisp"
                    name={tr(language, 'ລາຍຈ່າຍ', 'Expenses')}
                    fill="#DC2626"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Line
                    type="monotone"
                    dataKey="profitDisp"
                    name={tr(language, 'ກຳໄລສຸດທິ', 'Net Profit')}
                    stroke="#B45309"
                    strokeWidth={2.2}
                    dot={{ r: 2.5, fill: '#B45309' }}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>

          {/* Series Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t border-[#F0EAE0] text-xs">
            <div className="rounded-xl bg-[#FAF7F2] px-3 py-2">
              <div className="text-[11px] text-[#6B756D]">{tr(language, 'ລວມລາຍຮັບຊ່ວງນີ້', 'Range Revenue')}</div>
              <div className="font-mono-num font-bold text-[#14532D] mt-0.5">
                {formatDisp(seriesTotals.revenue)}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/75 border border-amber-200/70 px-3 py-2">
              <div className="text-[11px] text-[#92400E]">{tr(language, 'ສ່ວນຕ່າງສ່ວນຫຼຸດເພີ່ມ', 'Extra Disc. Diff')}</div>
              <div className="font-mono-num font-bold text-[#B45309] mt-0.5">
                -{formatDisp(seriesTotals.extraDiscount)}
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7F2] px-3 py-2">
              <div className="text-[11px] text-[#6B756D]">{tr(language, 'ລວມລາຍຈ່າຍຊ່ວງນີ້', 'Range Expenses')}</div>
              <div className="font-mono-num font-bold text-[#991B1B] mt-0.5">
                {formatDisp(seriesTotals.expenses)}
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7F2] px-3 py-2">
              <div className="text-[11px] text-[#6B756D]">{tr(language, 'ສ່ວນຕ່າງ (ຮັບ−ຈ່າຍ)', 'Range Cashflow')}</div>
              <div
                className={`font-mono-num font-bold mt-0.5 ${
                  seriesTotals.cashDiff >= 0 ? 'text-[#14532D]' : 'text-[#991B1B]'
                }`}
              >
                {seriesTotals.cashDiff > 0 ? '+' : ''}
                {formatDisp(seriesTotals.cashDiff)}
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7F2] px-3 py-2">
              <div className="text-[11px] text-[#6B756D]">{tr(language, 'ກຳໄລສຸດທິຊ່ວງນີ້', 'Range Net Profit')}</div>
              <div
                className={`font-mono-num font-bold mt-0.5 ${
                  seriesTotals.netProfit >= 0 ? 'text-[#1A241E]' : 'text-[#991B1B]'
                }`}
              >
                {seriesTotals.netProfit > 0 ? '+' : ''}
                {formatDisp(seriesTotals.netProfit)}
              </div>
            </div>
          </div>
        </div>

        {/* Channel & Payment Mix Donut Card */}
        <div className="dash-col-4 col-span-4 bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#B45309]" />
              <h2 className="text-sm font-bold text-[#1A241E]">
                {mixMode === 'channel'
                  ? tr(language, 'ຊ່ອງທາງລາຍຮັບ', 'Sales Channels')
                  : tr(language, 'ວິທີຊຳລະເງິນ', 'Payment Methods')}
              </h2>
            </div>
            <div className="inline-flex rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMixMode('channel')}
                className={`px-2 py-1 rounded-md font-bold cursor-pointer ${
                  mixMode === 'channel' ? 'bg-[#14532D] text-white' : 'text-[#4B554E]'
                }`}
              >
                {tr(language, 'ຊ່ອງທາງ', 'Channel')}
              </button>
              <button
                type="button"
                onClick={() => setMixMode('payment')}
                className={`px-2 py-1 rounded-md font-bold cursor-pointer ${
                  mixMode === 'payment' ? 'bg-[#14532D] text-white' : 'text-[#4B554E]'
                }`}
              >
                {tr(language, 'ຊຳລະ', 'Pay')}
              </button>
            </div>
          </div>

          {activeMixTotal <= 0 ? (
            <div className="h-[190px] flex flex-col items-center justify-center text-xs text-[#6B756D] bg-[#FAF7F2]/60 rounded-xl border border-dashed border-[#E5DFD3]">
              <ShoppingBag className="w-6 h-6 text-[#B5AC9B] mb-1.5" />
              <span>{tr(language, 'ຍັງບໍ່ມີຍອດຂາຍໃນຊ່ວງນີ້', 'No sales in this period')}</span>
            </div>
          ) : (
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={activeMixData.filter((d) => d.value > 0)}
                    dataKey="disp"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={2}
                  >
                    {activeMixData
                      .filter((d) => d.value > 0)
                      .map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                  </Pie>
                  <Tooltip content={<CafeChartTooltip valueFormatter={(v) => formatDispRaw(v)} />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-[#F0EAE0] text-xs">
            {activeMixData.map((row) => {
              const pct = activeMixTotal > 0 ? Math.round((row.value / activeMixTotal) * 100) : 0;
              return (
                <div key={row.key} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="text-[#3E4740] font-medium truncate">{row.name}</span>
                  </div>
                  <div className="font-mono-num shrink-0 text-right">
                    <span className="font-bold text-[#1A241E]">{formatDisp(row.value)}</span>
                    <span className="text-[10px] text-[#6B756D] ml-1.5 w-8 inline-block">{pct}%</span>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-between pt-2 border-t border-[#F0EAE0] text-[11px] text-[#5C665E]">
              <span className="inline-flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-[#B45309]" />
                {tr(language, 'ບິນສະມາຊິກ', 'Member bills')}
              </span>
              <span className="font-mono-num font-bold text-[#B45309]">
                {currentBucket.memberBills} / {members.length} {tr(language, 'ສະມາຊິກ', 'members')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Secondary Charts Row: Guests & Online Orders Trend (6 cols) + Expense Categories (6 cols) */}
      <div className="grid grid-cols-12 gap-5">
        {/* Guests & Online Orders Comparison Chart */}
        <div className="col-span-6 bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#1E3A5F]" />
              <h2 className="text-sm font-bold text-[#1A241E]">
                {tr(language, 'ແຂກເຂົ້າຮ້ານ & ອໍເດີ້ອອນລາຍ', 'Guests & Online Orders Trend')}
              </h2>
            </div>
            <div className="font-mono-num text-[11px] text-[#5C665E]">
              {tr(language, 'ລວມ:', 'Total:')} <strong className="text-[#1E3A5F]">{seriesTotals.guests}</strong>{' '}
              {tr(language, 'ຄົນ', 'guests')} ·{' '}
              <strong className="text-[#0F766E]">{seriesTotals.onlineCount}</strong>{' '}
              {tr(language, 'ອອນລາຍ', 'online')}
            </div>
          </div>

          <div className="h-[225px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={seriesBuckets} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFE9DD" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B756D' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6B756D' }} axisLine={false} tickLine={false} />
                <Tooltip
                  content={
                    <CafeChartTooltip
                      valueFormatter={(v, key) =>
                        key === 'guests'
                          ? `${Math.round(v)} ${tr(language, 'ຄົນ', 'guests')}`
                          : key === 'onlineCount'
                            ? `${Math.round(v)} ${tr(language, 'ອໍເດີ້', 'orders')}`
                            : `${Math.round(v)} ${tr(language, 'ບິນ', 'bills')}`
                      }
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  dataKey="guests"
                  name={tr(language, 'ແຂກເຂົ້າ (ຄົນ)', 'Guests')}
                  fill="#1E3A5F"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="onlineCount"
                  name={tr(language, 'ອໍເດີ້ອອນລາຍ', 'Online Orders')}
                  fill="#0F766E"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                />
                <Line
                  type="monotone"
                  dataKey="paidBills"
                  name={tr(language, 'ບິນຊຳລະແລ້ວ', 'Paid Bills')}
                  stroke="#B45309"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Expense Breakdown Block */}
        <div className="col-span-6 bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#991B1B]" />
              <h2 className="text-sm font-bold text-[#1A241E]">
                {tr(language, `ໝວດໝູ່ລາຍຈ່າຍ (${activePeriodLabel})`, `Expense Breakdown (${activePeriodLabel})`)}
              </h2>
            </div>
            <span className="font-mono-num text-xs font-bold text-[#991B1B]">
              {formatDisp(currentBucket.expenses)}
            </span>
          </div>

          {expenseBreakdown.length === 0 ? (
            <div className="h-[225px] flex flex-col items-center justify-center text-xs text-[#6B756D] bg-[#FAF7F2]/60 rounded-xl border border-dashed border-[#E5DFD3]">
              <Receipt className="w-6 h-6 text-[#B5AC9B] mb-1.5" />
              <span>{tr(language, 'ບໍ່ມີລາຍຈ່າຍທີ່ບັນທຶກໃນຊ່ວງນີ້', 'No expenses recorded in this period')}</span>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[225px] overflow-y-auto pr-1">
              {expenseBreakdown.map((cat) => {
                const pct =
                  currentBucket.expenses > 0
                    ? Math.round((cat.value / currentBucket.expenses) * 100)
                    : 0;
                return (
                  <div key={cat.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="inline-flex items-center gap-2 font-semibold text-[#1A241E] truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.name}
                      </span>
                      <span className="font-mono-num shrink-0">
                        <strong className="text-[#1A241E]">{formatDisp(cat.value)}</strong>
                        <span className="text-[#6B756D] text-[11px] ml-1.5">({pct}%)</span>
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#F0EAE0] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(2, pct)}%`, backgroundColor: cat.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Detailed Daily / Monthly / Yearly Income vs Expense Comparison Table */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E5DFD3] bg-[#FAF7F2] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#1A241E]">
              {granularity === 'daily'
                ? tr(language, 'ຕາຕະລາງສົມທຽບ ຮັບ − ຈ່າຍ ແຕ່ລະວັນ', 'Daily Income vs Expense Comparison Table')
                : granularity === 'monthly'
                  ? tr(
                      language,
                      `ຕາຕະລາງສົມທຽບ ຮັບ − ຈ່າຍ ແຕ່ລະເດືອນ (ປີ ${selectedMonth.slice(0, 4)})`,
                      `Monthly Income vs Expense Comparison (${selectedMonth.slice(0, 4)})`
                    )
                  : tr(language, 'ຕາຕະລາງສົມທຽບ ຮັບ − ຈ່າຍ ແຕ່ລະປີ', 'Yearly Income vs Expense Comparison')}
            </h2>
            <p className="text-[11px] text-[#6B756D]">
              {tr(
                language,
                'ກົດໃສ່ແຖວໃດກໍໄດ້ເພື່ອເບິ່ງລາຍລະອຽດບັອກ KPI ຂອງຊ່ວງເວລານັ້ນ.',
                'Click any row to focus KPI blocks and breakdowns on that period.'
              )}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#3E4740] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyActiveRows}
              onChange={(e) => setOnlyActiveRows(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#14532D] cursor-pointer"
            />
            {tr(language, 'ສະແດງສະເພາະທີ່ມີລາຍການ', 'Only active periods')}
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[820px]">
            <thead>
              <tr className="border-b border-[#E5DFD3] bg-white text-[#5C665E]">
                <th className="py-2.5 px-4 font-bold">
                  {granularity === 'daily'
                    ? tr(language, 'ວັນທີ', 'Date')
                    : granularity === 'monthly'
                      ? tr(language, 'ເດືອນ', 'Month')
                      : tr(language, 'ປີ', 'Year')}
                </th>
                <th className="py-2.5 px-3 font-bold text-right">{tr(language, 'ແຂກເຂົ້າ', 'Guests')}</th>
                <th className="py-2.5 px-3 font-bold text-right">{tr(language, 'ບິນ', 'Bills')}</th>
                <th className="py-2.5 px-3 font-bold text-right">{tr(language, 'ອອນລາຍ', 'Online')}</th>
                <th className="py-2.5 px-3 font-bold text-right text-[#B45309]">
                  {tr(language, 'ສ່ວນຫຼຸດເພີ່ມ', 'Extra Disc.')}
                </th>
                <th className="py-2.5 px-3 font-bold text-right text-[#14532D]">
                  {tr(language, 'ລາຍຮັບ', 'Revenue')}
                </th>
                <th className="py-2.5 px-3 font-bold text-right">{tr(language, 'ຕົ້ນທຶນ', 'COGS')}</th>
                <th className="py-2.5 px-3 font-bold text-right text-[#991B1B]">
                  {tr(language, 'ລາຍຈ່າຍ', 'Expenses')}
                </th>
                <th className="py-2.5 px-3 font-bold text-right">
                  {tr(language, 'ສ່ວນຕ່າງ (ຮັບ−ຈ່າຍ)', 'Cashflow')}
                </th>
                <th className="py-2.5 px-3 font-bold text-right">
                  {tr(language, 'ກຳໄລສຸດທິ', 'Net Profit')}
                </th>
                <th className="py-2.5 px-4 font-bold text-right">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EAE0] font-mono-num">
              {visibleTableRows.map((row) => {
                const isSelected = row.key === activeKey;
                const isZero =
                  row.revenue === 0 &&
                  row.expenses === 0 &&
                  row.paidBills === 0 &&
                  row.onlineCount === 0 &&
                  row.guests === 0;
                return (
                  <tr
                    key={row.key}
                    onClick={() => {
                      if (granularity === 'daily') setSelectedDate(row.key);
                      else if (granularity === 'monthly') setSelectedMonth(row.key);
                      else setSelectedYear(row.key);
                    }}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? 'bg-emerald-50/80 font-semibold'
                        : isZero
                          ? 'text-[#9A9386] hover:bg-[#FAF7F2]'
                          : 'hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-sans font-semibold text-[#1A241E] whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        {isSelected && <span className="w-2 h-2 rounded-full bg-[#14532D] shrink-0" />}
                        <span>{row.fullLabel}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">{row.guests || '0'}</td>
                    <td className="py-2.5 px-3 text-right">{row.paidBills || '0'}</td>
                    <td className="py-2.5 px-3 text-right text-[#0F766E]">{row.onlineCount || '0'}</td>
                    <td className="py-2.5 px-3 text-right font-semibold text-[#B45309]">
                      {row.extraDiscount > 0 ? `-${formatDisp(row.extraDiscount)}` : '0'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-[#14532D]">
                      {formatDisp(row.revenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#5C665E]">
                      {formatDisp(row.cogs)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-[#991B1B]">
                      {formatDisp(row.expenses)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold ${
                        row.cashDiff > 0
                          ? 'text-[#14532D]'
                          : row.cashDiff < 0
                            ? 'text-[#991B1B]'
                            : 'text-[#6B756D]'
                      }`}
                    >
                      {row.cashDiff > 0 ? '+' : ''}
                      {formatDisp(row.cashDiff)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold ${
                        row.netProfit > 0
                          ? 'text-[#1A241E]'
                          : row.netProfit < 0
                            ? 'text-[#991B1B]'
                            : 'text-[#6B756D]'
                      }`}
                    >
                      {row.netProfit > 0 ? '+' : ''}
                      {formatDisp(row.netProfit)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {row.revenue > 0 ? `${row.marginPct}%` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#D9D1C2] bg-[#FAF7F2] font-mono-num font-bold text-[#1A241E]">
                <td className="py-3 px-4 font-sans">
                  {tr(language, 'ລວມທັງໝົດ', 'TOTAL')} ({seriesBuckets.length})
                </td>
                <td className="py-3 px-3 text-right">{seriesTotals.guests.toLocaleString()}</td>
                <td className="py-3 px-3 text-right">{seriesTotals.paidBills.toLocaleString()}</td>
                <td className="py-3 px-3 text-right text-[#0F766E]">
                  {seriesTotals.onlineCount.toLocaleString()}
                </td>
                <td className="py-3 px-3 text-right text-[#B45309]">
                  {seriesTotals.extraDiscount > 0 ? `-${formatDisp(seriesTotals.extraDiscount)}` : '0'}
                </td>
                <td className="py-3 px-3 text-right text-[#14532D]">
                  {formatDisp(seriesTotals.revenue)}
                </td>
                <td className="py-3 px-3 text-right text-[#5C665E]">
                  {formatDisp(seriesTotals.cogs)}
                </td>
                <td className="py-3 px-3 text-right text-[#991B1B]">
                  {formatDisp(seriesTotals.expenses)}
                </td>
                <td
                  className={`py-3 px-3 text-right ${
                    seriesTotals.cashDiff >= 0 ? 'text-[#14532D]' : 'text-[#991B1B]'
                  }`}
                >
                  {seriesTotals.cashDiff > 0 ? '+' : ''}
                  {formatDisp(seriesTotals.cashDiff)}
                </td>
                <td
                  className={`py-3 px-3 text-right ${
                    seriesTotals.netProfit >= 0 ? 'text-[#1A241E]' : 'text-[#991B1B]'
                  }`}
                >
                  {seriesTotals.netProfit > 0 ? '+' : ''}
                  {formatDisp(seriesTotals.netProfit)}
                </td>
                <td className="py-3 px-4 text-right">
                  {seriesTotals.revenue > 0 ? `${seriesTotals.marginPct}%` : '—'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Bottom Row: Top Selling Items & Recent Bills for Selected Period */}
      <div className="grid grid-cols-2 gap-5">
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1A241E]">
              {tr(language, 'ເມນູຂາຍດີອັນດັບຕົ້ນ', 'Top Selling Items')}
            </h3>
            <span className="text-[11px] text-[#6B756D]">{activePeriodLabel}</span>
          </div>
          {topItems.length === 0 ? (
            <p className="text-xs text-[#6B756D] py-6 text-center">
              {tr(language, 'ຍັງບໍ່ມີຍອດຂາຍໃນຊ່ວງເວລານີ້', 'No completed sales in this period')}
            </p>
          ) : (
            <div className="space-y-2.5">
              {topItems.map((it, i) => {
                const widthPct = Math.max(4, Math.round((it.rev / maxTopRev) * 100));
                return (
                  <div key={`${it.name}_${i}`} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-[#1A241E] truncate">
                        <span className="font-mono-num text-[#B45309] mr-2">#{i + 1}</span>
                        {language === 'lo' ? it.nameLo : it.name}
                      </div>
                      <div className="font-mono-num text-right shrink-0">
                        <span className="font-bold text-[#14532D] mr-2.5">{it.qty}×</span>
                        <span className="text-[#3E4740] font-semibold">{formatDisp(it.rev)}</span>
                      </div>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#F0EAE0] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#14532D]/80"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1A241E]">
              {tr(language, 'ປະຫວັດບິນຫຼ້າສຸດ', 'Recent Bills')}
            </h3>
            <span className="text-[11px] text-[#6B756D]">{activePeriodLabel}</span>
          </div>
          {periodRecentBills.length === 0 ? (
            <p className="text-xs text-[#6B756D] py-6 text-center">
              {tr(language, 'ຍັງບໍ່ມີບິນໃນຊ່ວງເວລານີ້', 'No bills recorded in this period')}
            </p>
          ) : (
            <div className="divide-y divide-[#F0EAE0]">
              {periodRecentBills.map(({ raw: o, ms, dateKey }) => (
                <div key={o.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-bold text-[#1A241E]">{o.orderNumber}</span>
                      {o.source === 'online' && (
                        <span className="text-[10px] font-bold px-1.5 py-0 rounded bg-teal-50 border border-teal-200 text-[#0F766E]">
                          Online
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#6B756D] truncate">
                      {o.tableName ||
                        (o.orderType === 'takeaway'
                          ? tr(language, 'ກັບບ້ານ', 'Takeaway')
                          : o.orderType === 'delivery'
                            ? tr(language, 'ຈັດສົ່ງ', 'Delivery')
                            : tr(language, 'ນັ່ງຮ້ານ', 'Dine-in'))}
                      {o.guestCount ? ` · ${o.guestCount} ${tr(language, 'ຄົນ', 'ppl')}` : ''}
                      {o.memberName ? ` · ★ ${o.memberName}` : ''}
                      {ms ? ` · ${granularity === 'daily' ? formatTimeHHMM(ms) : `${formatShortDay(dateKey)} ${formatTimeHHMM(ms)}`}` : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="font-bold text-[#14532D]">{formatDisp(o.netTotal)}</div>
                    {(o.discountAmount || 0) > 0 && (
                      <div className="text-[10px] font-semibold text-[#B45309]">
                        {tr(language, 'ຫຼຸດເພີ່ມ', 'Extra')} -{formatDisp(o.discountAmount)}
                      </div>
                    )}
                    <div
                      className={`text-[10px] font-semibold ${
                        o.paymentStatus === 'paid'
                          ? 'text-[#14532D]'
                          : o.paymentStatus === 'credit'
                            ? 'text-red-700'
                            : 'text-[#B45309]'
                      }`}
                    >
                      {o.paymentStatus === 'paid'
                        ? tr(language, 'ຊຳລະແລ້ວ', 'Paid')
                        : o.paymentStatus === 'credit'
                          ? tr(language, 'ຕິດໜີ້', 'Credit')
                          : o.paymentStatus === 'partial'
                            ? tr(language, 'ຈ່າຍບາງສ່ວນ', 'Partial')
                            : tr(language, 'ລໍຖ້າຊຳລະ', o.paymentStatus)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
