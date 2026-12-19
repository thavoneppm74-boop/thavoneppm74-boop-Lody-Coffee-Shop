import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  ChefHat,
  Clock,
  Coffee,
  Globe,
  LogOut,
  Monitor,
  Package,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
  Ticket,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { AlertJumpTarget, AppView, CurrencyCode, ModuleKey } from '../types/cafe';
import { useCafe } from '../context/CafeContext';
import { BrandLogo } from './BrandLogo';
import { OrderAlertCenter } from './OrderAlertCenter';
import { VoiceHeaderButton } from './VoiceCounterAssistant';
import { CustomerDisplayLauncherModal } from './CustomerDisplayLauncherModal';
import { LABELS, MODULE_LABELS, ROLE_LABELS, tr } from '../constants/i18n';
import { convertFromBase, DEFAULT_EXCHANGE_RATES, formatMoney } from '../utils/cafeMath';
import { timestampToMs } from '../utils/csvHelper';
import { DraftEntry } from '../utils/workspaceDraft';

interface Props {
  onOpenView: (view: AppView) => void;
  onResumeView: (view: AppView) => void;
  onDismissDraft: (view: AppView) => void;
  onNavigateAlert: (target: AlertJumpTarget) => void;
  unfinishedDrafts: DraftEntry[];
  idleMinutes: number;
  onChangeIdleMinutes: (mins: number) => void;
}

interface LauncherTileSpec {
  view: AppView;
  module: ModuleKey;
  icon: React.FC<{ className?: string }>;
  tileClass: string;
  iconBoxClass: string;
  subTextClass: string;
  customLabel?: { lo: string; en: string };
}

const LAUNCHER_TILES: LauncherTileSpec[] = [
  {
    view: 'pos',
    module: 'pos',
    icon: Store,
    tileClass: 'bg-[#14532D] text-white border-[#0F3F22] hover:bg-[#0F4223]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-emerald-100/90',
  },
  {
    view: 'kds',
    module: 'kds',
    icon: ChefHat,
    tileClass: 'bg-[#B45309] text-white border-[#964407] hover:bg-[#9A4607]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-amber-100/90',
  },
  {
    view: 'tables',
    module: 'tables',
    icon: UtensilsCrossed,
    tileClass: 'bg-[#1E3A8A] text-white border-[#172E6E] hover:bg-[#172E6E]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-blue-100/90',
  },
  {
    view: 'online_orders',
    module: 'online_orders',
    icon: ShoppingBag,
    tileClass: 'bg-[#0F766E] text-white border-[#0B5A54] hover:bg-[#0C615A]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-teal-100/90',
  },
  {
    view: 'recipes',
    module: 'recipes',
    icon: BookOpen,
    tileClass: 'bg-[#9A3412] text-white border-[#7C290D] hover:bg-[#822B0E]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-orange-100/90',
  },
  {
    view: 'members',
    module: 'members',
    icon: Sparkles,
    tileClass: 'bg-[#5B21B6] text-white border-[#481893] hover:bg-[#4E1B9E]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-violet-100/90',
  },
  {
    view: 'menu',
    module: 'menu',
    icon: Coffee,
    tileClass: 'bg-[#5C3A21] text-white border-[#472C19] hover:bg-[#4D301B]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-amber-100/90',
  },
  {
    view: 'promotions',
    module: 'menu',
    icon: Ticket,
    customLabel: { lo: 'ໂປຣໂມຊັ້ນ & ຄູປອງ', en: 'Promotions & Coupons' },
    tileClass: 'bg-[#9F1239] text-white border-[#810D2D] hover:bg-[#890F31]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-rose-100/90',
  },
  {
    view: 'inventory',
    module: 'inventory',
    icon: Package,
    tileClass: 'bg-[#334155] text-white border-[#253040] hover:bg-[#283547]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-slate-200/90',
  },
  {
    view: 'dashboard',
    module: 'dashboard',
    icon: BarChart3,
    tileClass: 'bg-[#0369A1] text-white border-[#025380] hover:bg-[#025888]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-sky-100/90',
  },
  {
    view: 'finance',
    module: 'finance',
    icon: Wallet,
    tileClass: 'bg-[#3F6212] text-white border-[#314D0D] hover:bg-[#35540F]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-lime-100/90',
  },
  {
    view: 'employees',
    module: 'employees',
    icon: Users,
    tileClass: 'bg-[#155E75] text-white border-[#0F4A5D] hover:bg-[#114F63]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-cyan-100/90',
  },
  {
    view: 'settings',
    module: 'settings',
    icon: Settings,
    tileClass: 'bg-[#701A75] text-white border-[#58135C] hover:bg-[#5E1563]',
    iconBoxClass: 'bg-white/15 text-white',
    subTextClass: 'text-fuchsia-100/90',
  },
];

function getModuleTitle(view: AppView, language: 'lo' | 'en'): string {
  if (view === 'promotions') {
    return tr(language, 'ໂປຣໂມຊັ້ນ & ຄູປອງ', 'Promotions & Coupons');
  }
  const mod = view as ModuleKey;
  return MODULE_LABELS[mod]?.[language] || String(view);
}

const WaterDropletOverlay: React.FC<{ idSuffix: string; mode: 'bg' | 'dark' }> = ({
  idSuffix,
  mode,
}) => {
  const pid = `water-drops-${idSuffix}`;
  const dropFill = mode === 'bg' ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)';
  const dropShade = mode === 'bg' ? 'rgba(72,34,12,0.18)' : 'rgba(0,0,0,0.42)';
  const glint = mode === 'bg' ? 'rgba(255,255,255,0.52)' : 'rgba(255,255,255,0.34)';

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full select-none"
    >
      <defs>
        <pattern id={pid} width="180" height="180" patternUnits="userSpaceOnUse">
          {/* Medium droplet 1 */}
          <ellipse cx="32" cy="36" rx="8.5" ry="10.5" fill={dropShade} transform="translate(1.2 1.8)" />
          <ellipse cx="32" cy="36" rx="8.5" ry="10.5" fill={dropFill} />
          <circle cx="29" cy="32" r="2.1" fill={glint} />

          {/* Small droplet 2 */}
          <circle cx="88" cy="24" r="4.5" fill={dropShade} transform="translate(0.9 1.3)" />
          <circle cx="88" cy="24" r="4.5" fill={dropFill} />
          <circle cx="86.5" cy="22.4" r="1.2" fill={glint} />

          {/* Teardrop 3 */}
          <path
            d="M142 30 C146 38 149 42 149 47 A7 7 0 1 1 135 47 C135 42 138 38 142 30 Z"
            fill={dropShade}
            transform="translate(1.2 1.6)"
          />
          <path
            d="M142 30 C146 38 149 42 149 47 A7 7 0 1 1 135 47 C135 42 138 38 142 30 Z"
            fill={dropFill}
          />
          <circle cx="140" cy="45" r="1.6" fill={glint} />

          {/* Tiny cluster */}
          <circle cx="62" cy="74" r="3" fill={dropShade} transform="translate(0.7 1)" />
          <circle cx="62" cy="74" r="3" fill={dropFill} />
          <circle cx="61" cy="72.8" r="0.85" fill={glint} />

          <ellipse cx="114" cy="96" rx="9.5" ry="7.5" fill={dropShade} transform="translate(1.2 1.6)" />
          <ellipse cx="114" cy="96" rx="9.5" ry="7.5" fill={dropFill} />
          <circle cx="110.5" cy="93.5" r="2" fill={glint} />

          {/* Teardrop 4 */}
          <path
            d="M28 112 C31.5 119 34 123 34 127.5 A6 6 0 1 1 22 127.5 C22 123 24.5 119 28 112 Z"
            fill={dropShade}
            transform="translate(1.1 1.5)"
          />
          <path
            d="M28 112 C31.5 119 34 123 34 127.5 A6 6 0 1 1 22 127.5 C22 123 24.5 119 28 112 Z"
            fill={dropFill}
          />
          <circle cx="26.2" cy="126" r="1.4" fill={glint} />

          {/* Small droplet 5 */}
          <circle cx="162" cy="118" r="4" fill={dropShade} transform="translate(0.8 1.2)" />
          <circle cx="162" cy="118" r="4" fill={dropFill} />
          <circle cx="160.7" cy="116.7" r="1" fill={glint} />

          {/* Medium droplet 6 */}
          <ellipse cx="82" cy="152" rx="7" ry="8.5" fill={dropShade} transform="translate(1 1.5)" />
          <ellipse cx="82" cy="152" rx="7" ry="8.5" fill={dropFill} />
          <circle cx="79.5" cy="148.8" r="1.8" fill={glint} />

          {/* Tiny droplet 7 */}
          <circle cx="138" cy="156" r="3.2" fill={dropShade} transform="translate(0.7 1)" />
          <circle cx="138" cy="156" r="3.2" fill={dropFill} />
          <circle cx="137" cy="154.8" r="0.9" fill={glint} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${pid})`} />
    </svg>
  );
};

export const HomeLauncherView: React.FC<Props> = ({
  onOpenView,
  onResumeView,
  onDismissDraft,
  onNavigateAlert,
  unfinishedDrafts,
  idleMinutes,
  onChangeIdleMinutes,
}) => {
  const {
    userProfile,
    settings,
    language,
    setLanguage,
    branches,
    activeBranchId,
    setActiveBranchId,
    displayCurrency,
    setDisplayCurrency,
    hasPermission,
    logout,
    orders,
    tables,
    onlineOrders,
    reservations,
    kitchenTickets,
    ingredients,
  } = useCafe();

  const [customerDisplayOpen, setCustomerDisplayOpen] = useState(false);

  const rates = settings?.exchangeRates || DEFAULT_EXCHANGE_RATES;
  const fmt = (amountLak: number) =>
    formatMoney(convertFromBase(amountLak, displayCurrency, rates), displayCurrency);

  const todayStats = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startMs = startOfDay.getTime();

    let paidCount = 0;
    let paidRevenue = 0;
    let creditCount = 0;
    let creditDue = 0;

    for (const o of orders) {
      if (o.branchId !== activeBranchId || o.status === 'cancelled') continue;
      const ms = timestampToMs(o.createdAt);
      if (o.paymentStatus === 'paid' && ms >= startMs) {
        paidCount++;
        paidRevenue += o.netTotal || 0;
      }
      if ((o.paymentStatus === 'credit' || o.isCredit) && (o.dueAmount || 0) > 0) {
        creditCount++;
        creditDue += o.dueAmount || 0;
      }
    }

    const branchTables = tables.filter((t) => t.branchId === activeBranchId);
    const occupiedTables = branchTables.filter(
      (t) => t.status === 'occupied' || t.status === 'billing'
    ).length;

    const pendingKds = kitchenTickets.filter(
      (t) => t.branchId === activeBranchId && t.status !== 'served'
    ).length;

    const pendingOnline =
      onlineOrders.filter((o) => o.branchId === activeBranchId && o.status === 'received').length +
      reservations.filter((r) => r.branchId === activeBranchId && r.status === 'pending').length;

    const lowStock = ingredients.filter((ing) => {
      const qty = ing.branchStocks?.[activeBranchId] ?? 0;
      return qty <= ing.minStock || ing.kitchenStatus === 'low' || ing.kitchenStatus === 'out';
    }).length;

    return {
      paidCount,
      paidRevenue,
      creditCount,
      creditDue,
      totalTables: branchTables.length,
      occupiedTables,
      pendingKds,
      pendingOnline,
      lowStock,
    };
  }, [orders, tables, kitchenTickets, onlineOrders, reservations, ingredients, activeBranchId]);

  const permittedTiles = useMemo(
    () => LAUNCHER_TILES.filter((t) => hasPermission(t.module, 'view')),
    [hasPermission]
  );

  const dirtySet = useMemo(
    () => new Map(unfinishedDrafts.map((d) => [d.view, d])),
    [unfinishedDrafts]
  );

  const storeTagline =
    language === 'lo'
      ? settings?.taglineLo || settings?.tagline || 'ໜ້າຫຼັກລະບົບບໍລິຫານຮ້ານ'
      : settings?.tagline || settings?.taglineLo || 'POS Home Launcher';

  const getTileSubMeta = (tile: LauncherTileSpec): string => {
    const draft = dirtySet.get(tile.view);
    if (draft) {
      return tr(language, 'ຍັງບັນທຶກບໍ່ແລ້ວ · ກົດເພື່ອເຮັດຕໍ່', 'Unfinished draft · Resume');
    }
    if (tile.view === 'kds') {
      return todayStats.pendingKds > 0
        ? tr(language, `${todayStats.pendingKds} ລາຍການລໍຖ້າ`, `${todayStats.pendingKds} active`)
        : tr(language, 'ຄົວ & ບາ', 'Kitchen & Bar');
    }
    if (tile.view === 'online_orders') {
      return todayStats.pendingOnline > 0
        ? tr(language, `${todayStats.pendingOnline} ລໍຖ້າຮັບ`, `${todayStats.pendingOnline} pending`)
        : tr(language, 'ສັ່ງອອນລາຍ & ຈອງ', 'Online & Bookings');
    }
    if (tile.view === 'tables') {
      return tr(
        language,
        `ໃຊ້ງານ ${todayStats.occupiedTables}/${todayStats.totalTables} ໂຕະ`,
        `${todayStats.occupiedTables}/${todayStats.totalTables} occupied`
      );
    }
    if (tile.view === 'inventory' && todayStats.lowStock > 0) {
      return tr(language, `ໃກ້ໝົດ ${todayStats.lowStock} ລາຍການ`, `${todayStats.lowStock} low stock`);
    }
    if (tile.view === 'pos') {
      return tr(language, 'ຂາຍໜ້າຮ້ານ & ເກັບເງິນ', 'Orders & Checkout');
    }
    if (tile.view === 'finance' && todayStats.creditCount > 0) {
      return tr(language, `ຕິດໜີ້ ${todayStats.creditCount} ບິນ`, `${todayStats.creditCount} unpaid bills`);
    }
    return tile.customLabel ? tile.customLabel[language === 'lo' ? 'en' : 'lo'] : MODULE_LABELS[tile.module][language === 'lo' ? 'en' : 'lo'];
  };

  return (
    <div className="relative min-h-screen flex flex-col home-launcher-bg text-[#1A241E] overflow-x-clip">
      <WaterDropletOverlay idSuffix="page-bg" mode="bg" />

      {/* Top Bar: Logo & Title top-left, Alerts + Idle Timer + Branch/Currency/Lang/Logout top-right */}
      <header className="sticky top-0 z-30 bg-white/94 backdrop-blur-md border-b border-[#E5DFD3] px-3 sm:px-6 h-16 flex items-center justify-between gap-3 flex-nowrap no-print">
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <BrandLogo size="md" subtitle={storeTagline} />
          {userProfile && (
            <div className="hidden xl:flex items-center gap-2 pl-3 border-l border-[#E5DFD3] text-xs text-[#5C665E]">
              <UserCheck className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
              <span className="font-semibold text-[#1A241E] truncate max-w-[160px]">
                {userProfile.displayName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{ROLE_LABELS[userProfile.role][language]}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <VoiceHeaderButton />
          <OrderAlertCenter onSelectView={onOpenView} onNavigateAlert={onNavigateAlert} />

          <div
            className="hidden md:inline-flex items-center gap-1.5 border border-[#E5DFD3] rounded-lg px-2 py-1.5 bg-[#FAF7F2] text-xs text-[#3E4740]"
            title={tr(
              language,
              'ເວລາພັກໜ້າຈໍອັດຕະໂນມັດ (ກັບມາໜ້າຫຼັກເມື່ອບໍ່ມີການໃຊ້ງານ)',
              'Auto-return screensaver timer when idle'
            )}
          >
            <Clock className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
            <select
              value={idleMinutes}
              onChange={(e) => onChangeIdleMinutes(Number(e.target.value))}
              aria-label={tr(language, 'ເວລາພັກໜ້າຈໍ', 'Idle timeout')}
              className="bg-transparent text-xs font-semibold text-[#1A241E] focus:outline-none cursor-pointer"
            >
              <option value={2}>{tr(language, 'ພັກຈໍ 2 ນາທີ', 'Idle 2m')}</option>
              <option value={3}>{tr(language, 'ພັກຈໍ 3 ນາທີ', 'Idle 3m')}</option>
              <option value={5}>{tr(language, 'ພັກຈໍ 5 ນາທີ', 'Idle 5m')}</option>
              <option value={10}>{tr(language, 'ພັກຈໍ 10 ນາທີ', 'Idle 10m')}</option>
              <option value={0}>{tr(language, 'ປິດພັກຈໍ', 'Idle Off')}</option>
            </select>
          </div>

          {branches.length > 0 && (
            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              disabled={userProfile?.role !== 'owner' && userProfile?.branchId !== 'all'}
              aria-label={tr(language, 'ສາຂາ', 'Branch')}
              className="text-xs font-medium border border-[#E5DFD3] rounded-lg px-2 sm:px-2.5 py-1.5 bg-[#FAF7F2] text-[#1A241E] max-w-[130px] sm:max-w-none shrink-0"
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
            onChange={(e) => setDisplayCurrency(e.target.value as CurrencyCode)}
            className="font-mono-num text-xs font-semibold border border-[#E5DFD3] rounded-lg px-2 py-1.5 bg-[#FAF7F2] text-[#1A241E] shrink-0"
            aria-label="Currency"
          >
            <option value="LAK">LAK (₭)</option>
            <option value="THB">THB (฿)</option>
            <option value="USD">USD ($)</option>
          </select>

          <div className="inline-flex rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] p-0.5 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => setLanguage('lo')}
              className={`px-2 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                language === 'lo' ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
              }`}
            >
              ລາວ
            </button>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                language === 'en' ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={logout}
            title={LABELS[language].signOut}
            aria-label={LABELS[language].signOut}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold text-[#5C665E] hover:text-red-700 hover:bg-red-50 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{LABELS[language].signOut}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-5">
        {/* Unfinished Work / Unsaved Draft Resume Banner — shown ONLY when a background form or bill has unsaved input */}
        {unfinishedDrafts.length > 0 && (
          <section
            aria-live="polite"
            className="bg-amber-50/95 border border-amber-300 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-[#B45309] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#78350F]">
                  {tr(
                    language,
                    'ກັບໄປໜ້າທັດມາ — ຍັງບັນທຶກບໍ່ແລ້ວ (ຂໍ້ມູນທີ່ປ້ອນຄ້າງໄວ້ຍັງຢູ່ຄືເກົ່າ)',
                    'Return to unfinished page — unsaved work is preserved'
                  )}
                </div>
                <div className="text-xs text-[#92400E] mt-0.5">
                  {unfinishedDrafts
                    .map((d) => {
                      const title = getModuleTitle(d.view, language);
                      const detail = language === 'lo' ? d.noteLo : d.noteEn;
                      return detail ? `${title} (${detail})` : title;
                    })
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {unfinishedDrafts.map((d) => (
                <div key={d.view} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onResumeView(d.view)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B45309] text-white text-xs font-bold hover:bg-[#964407] transition cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {tr(
                        language,
                        `ກັບໄປໜ້າ: ${getModuleTitle(d.view, language)}`,
                        `Resume: ${getModuleTitle(d.view, language)}`
                      )}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissDraft(d.view)}
                    title={tr(language, 'ປິດແຈ້ງເຕືອນນີ້', 'Dismiss reminder')}
                    aria-label={tr(language, 'ປິດແຈ້ງເຕືອນນີ້', 'Dismiss reminder')}
                    className="p-2 rounded-xl border border-amber-300 bg-white text-[#92400E] hover:bg-amber-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Two-column Workspace: Left Wider Dark-Gradient Droplet Summary Cards + Gap + Right 4-Column Compact Tiles */}
        <div className="flex-1 flex flex-col lg:flex-row items-stretch gap-6 lg:gap-9 xl:gap-11">
          {/* Left Column: All 4 cards in dark gradient + water droplets; Card 1 bottom aligns with top of Menu Row 2 */}
          <aside className="lg:w-[350px] xl:w-[400px] shrink-0 flex flex-col gap-3.5">
            {/* Top Black Card — bottom edge flush with top edge of Menu Row 2 (112px row1 + 12px gap = 124px) */}
            <div className="relative overflow-hidden rounded-2xl home-dark-card text-white px-5 py-4 lg:h-[124px] flex flex-col justify-between border border-white/15 shadow-lg">
              <WaterDropletOverlay idSuffix="card-sales" mode="dark" />
              <div className="relative z-10 text-xs font-medium text-stone-300 leading-none">
                {tr(language, 'ຍອດຂາຍມື້ນີ້ (ຊຳລະແລ້ວ)', "Today's Paid Sales")}
              </div>
              <div className="relative z-10 text-2xl sm:text-[26px] font-bold font-mono-num tabular-nums tracking-tight leading-tight">
                {fmt(todayStats.paidRevenue)}
              </div>
              <div className="relative z-10 text-xs text-stone-300 flex items-center gap-2 leading-none">
                <span className="font-mono-num tabular-nums font-semibold text-emerald-300">
                  {todayStats.paidCount}
                </span>
                <span>{tr(language, 'ບິນມື້ນີ້', 'bills today')}</span>
              </div>
            </div>

            {/* Middle Black Card — same dark gradient + water droplets */}
            <div className="relative overflow-hidden rounded-2xl home-dark-card text-white p-5 space-y-3 border border-white/15 shadow-lg">
              <WaterDropletOverlay idSuffix="card-queue" mode="dark" />
              <div className="relative z-10 text-xs font-bold text-stone-200">
                {tr(language, 'ສະຖານະໜ້າຮ້ານຕອນນີ້', 'Live Branch Queue')}
              </div>
              <div className="relative z-10 divide-y divide-white/10 text-xs">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-stone-300">{tr(language, 'ອໍເດີ້ຄ້າງໃນຄົວ / ບາ', 'Active KDS Tickets')}</span>
                  <span className="font-mono-num tabular-nums font-bold text-white">
                    {todayStats.pendingKds}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-stone-300">{tr(language, 'ອໍເດີ້ອອນລາຍ & ຈອງໂຕະ', 'Online & Bookings')}</span>
                  <span className="font-mono-num tabular-nums font-bold text-white">
                    {todayStats.pendingOnline}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-stone-300">{tr(language, 'ໂຕະທີ່ກຳລັງໃຊ້ງານ', 'Occupied Tables')}</span>
                  <span className="font-mono-num tabular-nums font-bold text-white">
                    {todayStats.occupiedTables} / {todayStats.totalTables}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom 2 Black Cards side-by-side — same dark gradient + water droplets */}
            <div className="grid grid-cols-2 gap-3.5 lg:flex-1">
              <div className="relative overflow-hidden rounded-2xl home-dark-card text-white p-5 space-y-2 border border-white/15 shadow-lg flex flex-col justify-between">
                <WaterDropletOverlay idSuffix="card-credit" mode="dark" />
                <div className="relative z-10 text-xs font-medium text-stone-300">
                  {tr(language, 'ບິນຕິດໜີ້ຄ້າງຊຳລະ', 'Unpaid Credit Bills')}
                </div>
                <div className="relative z-10 space-y-1">
                  <div className="text-lg font-bold font-mono-num tabular-nums text-amber-300">
                    {todayStats.creditCount} {tr(language, 'ບິນ', 'bills')}
                  </div>
                  <div className="text-xs font-mono-num tabular-nums text-stone-300">
                    {fmt(todayStats.creditDue)}
                  </div>
                </div>
              </div>

              <div className="relative overflow-hidden rounded-2xl home-dark-card text-white p-5 space-y-2 border border-white/15 shadow-lg flex flex-col justify-between">
                <WaterDropletOverlay idSuffix="card-stock" mode="dark" />
                <div className="relative z-10 text-xs font-medium text-stone-300">
                  {tr(language, 'ວັດຖຸດິບໃກ້ໝົດ / ໝົດ', 'Low / Out of Stock')}
                </div>
                <div className="relative z-10 text-lg font-bold font-mono-num tabular-nums text-emerald-300">
                  {todayStats.lowStock} {tr(language, 'ລາຍການ', 'items')}
                </div>
              </div>
            </div>
          </aside>

          {/* Right Column: 4-Column Compact Colored Tile Grid + Short Bottom Action Buttons */}
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-5">
            <section aria-label={tr(language, 'ເມນູຫຼັກທັງໝົດ', 'All Modules')}>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {permittedTiles.map((tile) => {
                  const Icon = tile.icon;
                  const label = tile.customLabel
                    ? tile.customLabel[language]
                    : MODULE_LABELS[tile.module][language];
                  const sub = getTileSubMeta(tile);
                  const hasDraft = dirtySet.has(tile.view);

                  return (
                    <button
                      key={tile.view}
                      type="button"
                      onClick={() => (hasDraft ? onResumeView(tile.view) : onOpenView(tile.view))}
                      className={`group relative rounded-2xl border px-3 py-3 min-h-[112px] lg:h-[112px] flex flex-col items-center justify-center text-center transition duration-150 active:scale-[0.98] cursor-pointer shadow-md ring-1 ring-white/20 ${
                        tile.tileClass
                      } ${hasDraft ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-[#B8744E]' : ''}`}
                    >
                      {hasDraft && (
                        <span className="absolute top-2 right-2 text-[10px] font-bold text-amber-200 bg-black/35 px-1.5 py-0.5 rounded-md whitespace-nowrap">
                          {tr(language, 'ຄ້າງໄວ້', 'Draft')}
                        </span>
                      )}

                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${tile.iconBoxClass}`}
                      >
                        <Icon className="w-7 h-7" />
                      </div>

                      <div className="mt-1.5 w-full min-w-0">
                        <div className="text-[13.5px] sm:text-sm font-bold leading-snug truncate">
                          {label}
                        </div>
                        <div className={`text-[11px] mt-0.5 truncate ${tile.subTextClass}`}>
                          {sub}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Bottom Section: Compact Customer Bill Display & Online Storefront Buttons (no description, no arrow) */}
            <section
              aria-label={tr(language, 'ໜ້າຈໍລູກຄ້າ ແລະ ເວັບອອນລາຍ', 'Customer Display & Storefront')}
              className="pt-3.5 border-t border-white/25"
            >
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCustomerDisplayOpen(true)}
                  className="rounded-xl bg-white/95 border border-white/60 hover:bg-white px-4 py-2.5 inline-flex items-center gap-2.5 text-left transition cursor-pointer shadow-md"
                >
                  <span className="w-8 h-8 rounded-lg bg-[#14532D]/12 text-[#14532D] flex items-center justify-center shrink-0">
                    <Monitor className="w-4 h-4" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-bold text-[#1A241E] whitespace-nowrap">
                    {tr(language, 'ຈໍບິນລູກຄ້າ', 'Customer Display')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenView('storefront')}
                  className="rounded-xl bg-white/95 border border-white/60 hover:bg-white px-4 py-2.5 inline-flex items-center gap-2.5 text-left transition cursor-pointer shadow-md"
                >
                  <span className="w-8 h-8 rounded-lg bg-[#B45309]/12 text-[#B45309] flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-bold text-[#1A241E] whitespace-nowrap">
                    {tr(language, 'ໜ້າເວັບອອນລາຍ', 'Online Storefront')}
                  </span>
                </button>
              </div>
            </section>
          </div>
        </div>
      </main>

      <CustomerDisplayLauncherModal
        open={customerDisplayOpen}
        onClose={() => setCustomerDisplayOpen(false)}
        initialPreset="customer_display"
      />
    </div>
  );
};
