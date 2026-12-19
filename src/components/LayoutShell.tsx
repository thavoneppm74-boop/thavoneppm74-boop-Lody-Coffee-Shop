import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ChefHat,
  Coffee,
  Globe,
  LayoutGrid,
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
} from 'lucide-react';
import { AlertJumpTarget, AppView, CurrencyCode, ModuleKey } from '../types/cafe';
import { useCafe } from '../context/CafeContext';
import { BrandLogo } from './BrandLogo';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';
import { OrderAlertCenter } from './OrderAlertCenter';
import { VoiceHeaderButton } from './VoiceCounterAssistant';
import {
  CustomerDisplayLauncherModal,
  DisplayScreenPreset,
} from './CustomerDisplayLauncherModal';
import { LABELS, MODULE_LABELS, ROLE_LABELS, tr } from '../constants/i18n';

interface Props {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onGoHome?: () => void;
  onNavigateAlert?: (target: AlertJumpTarget) => void;
  children: React.ReactNode;
}

interface NavItem {
  view: AppView;
  module: ModuleKey;
  icon: React.FC<{ className?: string }>;
  customLabel?: { lo: string; en: string };
}

const DAILY_NAV: NavItem[] = [
  { view: 'pos', module: 'pos', icon: Store },
  { view: 'kds', module: 'kds', icon: ChefHat },
  { view: 'tables', module: 'tables', icon: UtensilsCrossed },
  { view: 'online_orders', module: 'online_orders', icon: ShoppingBag },
  { view: 'recipes', module: 'recipes', icon: BookOpen },
  { view: 'members', module: 'members', icon: Sparkles },
];

const MGMT_NAV: NavItem[] = [
  { view: 'menu', module: 'menu', icon: Coffee },
  {
    view: 'promotions',
    module: 'menu',
    icon: Ticket,
    customLabel: { lo: 'ໂປຣໂມຊັ້ນ & ຄູປອງ', en: 'Promotions' },
  },
  { view: 'inventory', module: 'inventory', icon: Package },
  { view: 'dashboard', module: 'dashboard', icon: BarChart3 },
  { view: 'finance', module: 'finance', icon: Wallet },
  { view: 'employees', module: 'employees', icon: Users },
  { view: 'settings', module: 'settings', icon: Settings },
];

const MenuToggleIcon: React.FC<{ isOpen: boolean; className?: string }> = ({
  isOpen,
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M3 5.5H21" />
    <path d="M3 18.5H21" />
    <path d="M11.5 12H21" />
    {isOpen ? <path d="M8 8.5L4 12L8 15.5" /> : <path d="M4 8.5L8 12L4 15.5" />}
  </svg>
);

export const LayoutShell: React.FC<Props> = ({
  activeView,
  onSelectView,
  onGoHome,
  onNavigateAlert,
  children,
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
    onlineOrders,
    reservations,
    kitchenTickets,
  } = useCafe();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [customerDisplayOpen, setCustomerDisplayOpen] = useState(false);

  const pendingOnlineCount =
    onlineOrders.filter((o) => o.branchId === activeBranchId && o.status === 'received').length +
    reservations.filter((r) => r.branchId === activeBranchId && r.status === 'pending').length;
  const activeKdsCount = kitchenTickets.filter(
    (k) => k.branchId === activeBranchId && k.status !== 'served'
  ).length;

  const storeTagline =
    language === 'lo'
      ? settings?.taglineLo || settings?.tagline || 'ກາເຟພິເສດ & ອາຫານລາວສະໄໝໃໝ່'
      : settings?.tagline || settings?.taglineLo || 'Specialty Coffee & Modern Lao Kitchen';

  const renderNavSection = (title: string, items: NavItem[], isManagement = false) => {
    const allowed = items.filter((it) => hasPermission(it.module, 'view'));
    if (allowed.length === 0 && !isManagement) return null;

    return (
      <div className="space-y-1">
        <div className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#6B756D]">
          {title}
        </div>
        {allowed.map((it) => {
          const Icon = it.icon;
          const active = activeView === it.view;
          const label = it.customLabel ? it.customLabel[language] : MODULE_LABELS[it.module][language];
          const badge =
            it.view === 'online_orders' && pendingOnlineCount > 0
              ? pendingOnlineCount
              : it.view === 'kds' && activeKdsCount > 0
              ? activeKdsCount
              : 0;

          return (
            <button
              key={it.view}
              type="button"
              onClick={() => {
                onSelectView(it.view);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                active
                  ? 'bg-[#14532D] text-white shadow-sm'
                  : 'text-[#3E4740] hover:bg-[#EFE9DD] hover:text-[#1A241E]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </span>
              {badge > 0 && (
                <span
                  className={`font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-white/20 text-white' : 'bg-[#B45309] text-white'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const renderSidebarContent = (showBrandHeader: boolean) => (
    <div className="flex flex-col h-full bg-[#FAF7F2] border-r border-[#E5DFD3]">
      {showBrandHeader ? (
        <div className="p-3.5 border-b border-[#E5DFD3] flex items-center justify-between gap-2 shrink-0">
          <BrandLogo size="sm" subtitle={storeTagline} />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-transparent border-0 shadow-none text-[#1A241E] hover:bg-[#EFE9DD]/60 transition shrink-0 cursor-pointer"
            title={tr(language, 'ຊ້ອນເມນູ', 'Hide menu')}
            aria-label={tr(language, 'ຊ້ອນເມນູ', 'Hide menu')}
          >
            <MenuToggleIcon isOpen={true} />
          </button>
        </div>
      ) : (
        <div className="px-4 py-2 border-b border-[#E5DFD3] text-[11px] font-medium text-[#6B756D] truncate shrink-0">
          {storeTagline}
        </div>
      )}

      <div className="flex-1 overflow-y-auto no-scrollbar overscroll-contain px-3 py-2 space-y-3">
        {renderNavSection(LABELS[language].dailyOps, DAILY_NAV, false)}
        {renderNavSection(LABELS[language].management, MGMT_NAV, true)}
      </div>

      <div className="p-3 border-t border-[#E5DFD3] space-y-2 bg-white/60">
        {userProfile && (
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]">
            {userProfile.photoUrl ? (
              <img
                src={userProfile.photoUrl}
                alt={userProfile.displayName}
                className="w-8 h-8 rounded-full object-cover border border-[#E5DFD3] shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#14532D]/10 text-[#14532D] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-xs font-bold text-[#1A241E] truncate">
                {userProfile.displayName}
              </div>
              <div className="text-[10px] text-[#5C665E] truncate" title={userProfile.email}>
                {userProfile.email}
              </div>
              <div className="text-[10px] font-semibold text-[#14532D] mt-0.5 truncate">
                {ROLE_LABELS[userProfile.role][language]}
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onSelectView('storefront');
            setMobileOpen(false);
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-semibold text-[#14532D] hover:bg-[#FAF7F2] transition cursor-pointer"
        >
          <Globe className="w-4 h-4" />
          {LABELS[language].storefrontBtn}
        </button>

        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[#5C665E] hover:text-red-700 hover:bg-red-50 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          {LABELS[language].signOut}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#1A241E]">
      {/* Persistent Sticky Top Header (Brand logo, title, and icon-only menu toggle stay pinned at all times) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5DFD3] px-3 sm:px-5 h-14 flex items-center justify-between gap-3 flex-nowrap no-print">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0">
          {/* Shop Logo & Title — click to return to Home Launcher */}
          {onGoHome ? (
            <button
              type="button"
              onClick={onGoHome}
              className="text-left rounded-lg hover:opacity-85 transition cursor-pointer shrink-0"
              title={tr(language, 'ກັບໄປໜ້າຫຼັກ (Home Launcher)', 'Back to Home Launcher')}
            >
              <BrandLogo size="sm" />
            </button>
          ) : (
            <BrandLogo size="sm" />
          )}

          {/* Phone & Tablet drawer toggle button (immediately after shop title, transparent 3-line + >/< icon) */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="layout-mobile-menu-btn hidden items-center justify-center w-9 h-9 rounded-lg bg-transparent border-0 shadow-none text-[#1A241E] hover:bg-[#EFE9DD]/60 transition shrink-0 cursor-pointer"
            title={mobileOpen ? tr(language, 'ຊ້ອນເມນູ', 'Hide menu') : tr(language, 'ສະແດງເມນູ', 'Show menu')}
            aria-label={mobileOpen ? tr(language, 'ຊ້ອນເມນູ', 'Hide menu') : tr(language, 'ສະແດງເມນູ', 'Show menu')}
          >
            <MenuToggleIcon isOpen={mobileOpen} />
          </button>

          {/* Desktop & Laptop sidebar toggle button (immediately after shop title, transparent 3-line + >/< icon) */}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="layout-desktop-sidebar-toggle inline-flex items-center justify-center w-9 h-9 rounded-lg bg-transparent border-0 shadow-none text-[#1A241E] hover:bg-[#EFE9DD]/60 transition shrink-0 cursor-pointer"
            title={
              sidebarCollapsed
                ? tr(language, 'ສະແດງເມນູ', 'Show menu')
                : tr(language, 'ຊ້ອນເມນູ', 'Hide menu')
            }
            aria-label={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
          >
            <MenuToggleIcon isOpen={!sidebarCollapsed} />
          </button>

          <span className="text-[#D6CFC2] font-bold shrink-0">·</span>
          <div className="font-bold text-sm sm:text-base text-[#1A241E] whitespace-nowrap">
            {activeView === 'promotions'
              ? tr(language, 'ໂປຣໂມຊັ້ນ & ຄູປອງ', 'Promotions & Coupons')
              : activeView !== 'storefront' && activeView !== 'home'
                ? MODULE_LABELS[activeView as ModuleKey]?.[language]
                : ''}
          </div>
          {(activeView === 'pos' || activeView === 'kds' || activeView === 'tables') && (
            <button
              type="button"
              onClick={() => setCustomerDisplayOpen(true)}
              title={tr(
                language,
                'ຕັ້ງຄ່າ & ເປີດໜ້າຈໍແຍກ (HDMI / ສາຍ USB ຫຼື ໄຮ້ສາຍ iPad/ມືຖື)',
                'Setup & Launch External Screen (HDMI / USB / Wireless)'
              )}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-bold text-[#14532D] hover:bg-emerald-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" />
              <span>
                {activeView === 'kds'
                  ? tr(language, 'ຈໍຄົວ / ບາ (HDMI / USB / ໄຮ້ສາຍ)', 'KDS Screen (HDMI/USB/Wi-Fi)')
                  : activeView === 'tables'
                  ? tr(language, 'ຈໍໂຕະ (HDMI / USB / ໄຮ້ສາຍ)', 'Lobby Screen (HDMI/USB/Wi-Fi)')
                  : tr(language, 'ຈໍລູກຄ້າ (HDMI / USB / ໄຮ້ສາຍ)', 'Customer Display (HDMI/USB)')}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 justify-end">
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D6CEC0] bg-[#FAF7F2] text-xs font-bold text-[#14532D] hover:bg-[#EFE9DD] transition whitespace-nowrap shrink-0 cursor-pointer"
              title={tr(language, 'ກັບໄປໜ້າຫຼັກ', 'Return to Home Launcher')}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{tr(language, 'ໜ້າຫຼັກ', 'Home')}</span>
            </button>
          )}
          <VoiceHeaderButton />
          <OrderAlertCenter
            onSelectView={onSelectView}
            onNavigateAlert={onNavigateAlert}
            mutedWhenHidden={activeView === 'home'}
          />
          <HorizontalScrollStrip className="min-w-0 flex items-center py-0.5">
            <div className="flex items-center gap-1.5 sm:gap-2.5 ml-auto shrink-0">
              {branches.length > 0 && (
                <select
                  value={activeBranchId}
                  onChange={(e) => setActiveBranchId(e.target.value)}
                  disabled={userProfile?.role !== 'owner' && userProfile?.branchId !== 'all'}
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
            </div>
          </HorizontalScrollStrip>
        </div>
      </header>

      {/* Body below Sticky Header */}
      <div className="flex-1 flex min-w-0">
        {/* Tablet & Laptop Sidebar (visible by default, user-collapsible) */}
        <aside
          className={`${
            sidebarCollapsed ? 'hidden' : 'layout-sidebar block'
          } w-64 shrink-0 sticky top-14 h-[calc(100vh/var(--laptop-zoom,1)-3.5rem)] no-print`}
        >
          {renderSidebarContent(false)}
        </aside>

        {/* Phone Slide-out Drawer (phone only, hidden until toggled) */}
        {mobileOpen && (
          <div className="layout-mobile-drawer fixed inset-0 z-50 hidden">
            <div className="w-72 max-w-[85vw] h-full shadow-xl">{renderSidebarContent(true)}</div>
            <div className="flex-1 bg-black/35" onClick={() => setMobileOpen(false)} />
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-2.5 sm:p-4 lg:p-5 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      <CustomerDisplayLauncherModal
        open={customerDisplayOpen}
        onClose={() => setCustomerDisplayOpen(false)}
        initialPreset={
          (activeView === 'kds'
            ? 'kds_all'
            : activeView === 'tables'
            ? 'tables_display'
            : 'customer_display') as DisplayScreenPreset
        }
      />
    </div>
  );
};
