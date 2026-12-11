import React, { useState } from 'react';
import {
  Globe,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  X,
} from 'lucide-react';
import { NAV_ITEMS, ROLE_LABELS } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

const NAV_COLLAPSED_KEY = 'sabaibistro_nav_collapsed_v1';

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const {
    lang,
    setLang,
    activeView,
    setActiveView,
    setAppSurface,
    selectedBranchId,
    setSelectedBranchId,
    branches,
    userProfile,
    isOwner,
    can,
    logout,
    settings,
    isOnline,
    offlineQueue,
    syncOfflineQueue,
    onlineOrders,
    tableReservations,
    tables,
    toast,
  } = useCafe();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NAV_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleNavCollapsed = () => {
    setNavCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(NAV_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const visibleNav = NAV_ITEMS.filter((item) => can(item.key, 'view'));
  const inBranch = (branchId: string) => selectedBranchId === 'all' || branchId === selectedBranchId;
  const activeOnlineCount = onlineOrders.filter(
    (o) => inBranch(o.branchId) && o.status !== 'completed' && o.status !== 'cancelled',
  ).length;
  const activeResCount = tableReservations.filter(
    (r) => inBranch(r.branchId) && (r.status === 'pending' || r.status === 'confirmed'),
  ).length;
  const pendingResCount = tableReservations.filter((r) => inBranch(r.branchId) && r.status === 'pending').length;
  const cleaningTableCount = tables.filter((t) => inBranch(t.branchId) && t.status === 'cleaning').length;
  const posBadgeCount = activeOnlineCount + activeResCount;
  const tablesBadgeCount = pendingResCount + cleaningTableCount;

  const getNavBadgeCount = (key: string): number => {
    if (key === 'pos') return posBadgeCount;
    if (key === 'tables') return tablesBadgeCount;
    if (key === 'online_orders') return activeOnlineCount + activeResCount;
    return 0;
  };

  const currentNav = NAV_ITEMS.find((i) => i.key === activeView);
  const storeTitle = lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName;
  const currentBranchName =
    selectedBranchId === 'all'
      ? lang === 'lo'
        ? 'ທຸກສາຂາ'
        : 'All Branches'
      : branches.find((b) => b.id === selectedBranchId)?.[lang === 'lo' ? 'nameLo' : 'name'] || '';

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1A241E] flex">
      {/* Desktop Sidebar (Hideable via toggle button) */}
      {!navCollapsed && (
        <aside className="hidden lg:flex w-[264px] shrink-0 bg-white border-r border-[#E5DFD3] flex-col sticky top-0 h-screen no-print">
          <div className="px-4 py-4 border-b border-[#E5DFD3] flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <BrandLogo size="md" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#1A241E] truncate">{storeTitle}</div>
                <div className="text-[11px] text-[#526056] truncate">{currentBranchName}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleNavCollapsed}
              title={lang === 'lo' ? 'ຊ່ອນເມນູ' : 'Hide Menu'}
              className="p-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[#526056] hover:text-[#14532D] hover:border-[#14532D] cursor-pointer shrink-0"
              aria-label={lang === 'lo' ? 'ຊ່ອນເມນູ' : 'Hide Menu'}
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {visibleNav.map((item) => {
              const active = activeView === item.key;
              const badgeCount = getNavBadgeCount(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveView(item.key)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'bg-[#14532D] text-white' : 'text-[#1A241E] hover:bg-[#FAF7F2]'
                  }`}
                >
                  <span className="truncate">{lang === 'lo' ? item.lo : item.en}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                        active ? 'bg-white text-[#14532D]' : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-3 border-t border-[#E5DFD3] space-y-2 bg-white">
            <button
              type="button"
              onClick={() => setAppSurface('online_store')}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E] hover:bg-[#F3EDE2] cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#14532D]" />
              <span>{lang === 'lo' ? 'ໜ້າເວັບເພດຮ້ານ / ສັ່ງອອນລາຍ' : 'Restaurant Webpage'}</span>
            </button>

            <PWAInstallButton variant="sidebar" />

            <div className="pt-2 border-t border-[#E5DFD3] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1A241E] truncate">{userProfile?.displayName}</div>
                <div className="text-[11px] text-[#526056] truncate">
                  {userProfile ? ROLE_LABELS[userProfile.role][lang] : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={logout}
                title={lang === 'lo' ? 'ອອກຈາກລະບົບ' : 'Sign Out'}
                className="p-2 rounded-lg text-[#526056] hover:bg-red-50 hover:text-red-600 cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/40 flex no-print"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 bg-white h-full flex flex-col border-r border-[#E5DFD3]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-[#E5DFD3] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandLogo size="sm" />
                <span className="font-bold text-sm text-[#1A241E] truncate">{storeTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#FAF7F2] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNav.map((item) => {
                const active = activeView === item.key;
                const badgeCount = getNavBadgeCount(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveView(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active ? 'bg-[#14532D] text-white' : 'text-[#1A241E] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <span className="truncate">{lang === 'lo' ? item.lo : item.en}</span>
                    {badgeCount > 0 && (
                      <span
                        className={`font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                          active ? 'bg-white text-[#14532D]' : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[#E5DFD3] space-y-2">
              <button
                type="button"
                onClick={() => setAppSurface('online_store')}
                className="w-full py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold text-[#14532D]"
              >
                {lang === 'lo' ? 'ໜ້າເວັບເພດຮ້ານ / ສັ່ງອອນລາຍ' : 'Restaurant Webpage'}
              </button>
              <button
                type="button"
                onClick={logout}
                className="w-full py-2 rounded-lg border border-red-200 text-xs font-semibold text-red-700"
              >
                {lang === 'lo' ? 'ອອກຈາກລະບົບ' : 'Sign Out'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Always keeps Brand Logo + Store Name visible when menu is hidden */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5DFD3] px-4 lg:px-6 h-14 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#E5DFD3] hover:bg-[#FAF7F2] cursor-pointer shrink-0"
              aria-label={lang === 'lo' ? 'ສະແດງເມນູ' : 'Open menu'}
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleNavCollapsed}
              className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                navCollapsed
                  ? 'border-[#14532D] bg-[#14532D] text-white hover:bg-[#166534]'
                  : 'border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] hover:border-[#14532D]'
              }`}
            >
              {navCollapsed ? (
                <>
                  <PanelLeftOpen className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ສະແດງເມນູ' : 'Show Menu'}</span>
                </>
              ) : (
                <>
                  <PanelLeftClose className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ຊ່ອນເມນູ' : 'Hide Menu'}</span>
                </>
              )}
            </button>

            {/* Restaurant Logo & Store Title remain visible on mobile AND whenever desktop sidebar is hidden */}
            <div className={`flex items-center gap-2 min-w-0 ${navCollapsed ? 'flex' : 'flex lg:hidden'}`}>
              <BrandLogo size="sm" />
              <span className="font-bold text-xs sm:text-sm text-[#1A241E] truncate max-w-[160px] sm:max-w-[240px]">
                {storeTitle}
              </span>
              <span className="text-[#526056] hidden md:inline" aria-hidden="true">
                ·
              </span>
            </div>

            <div className="min-w-0 flex items-center gap-2 text-sm">
              <span className="font-bold text-[#1A241E] truncate">
                {currentNav ? (lang === 'lo' ? currentNav.lo : currentNav.en) : storeTitle}
              </span>
              <span className="text-[#526056] hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-[#526056] hidden sm:inline truncate">{currentBranchName}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {navCollapsed && (
              <button
                type="button"
                onClick={() => setAppSurface('online_store')}
                title={lang === 'lo' ? 'ໜ້າເວັບເພດຮ້ານ' : 'Restaurant Webpage'}
                className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ເວັບຮ້ານ' : 'Webpage'}</span>
              </button>
            )}

            {offlineQueue.length > 0 && isOnline && (
              <button
                type="button"
                onClick={() => void syncOfflineQueue()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? `ຊິ້ງ (${offlineQueue.length})` : `Sync (${offlineQueue.length})`}</span>
              </button>
            )}

            {/* Branch Selector */}
            {(isOwner || userProfile?.branchId === 'all') && branches.length > 0 && (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E] focus:outline-none focus:border-[#14532D] cursor-pointer"
              >
                <option value="all">{lang === 'lo' ? 'ທຸກສາຂາ' : 'All Branches'}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            )}

            {/* Language Switcher */}
            <button
              type="button"
              onClick={() => setLang(lang === 'lo' ? 'en' : 'lo')}
              className="h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold text-[#1A241E] hover:bg-[#FAF7F2] cursor-pointer whitespace-nowrap shrink-0"
            >
              {lang === 'lo' ? 'EN' : 'ລາວ'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[80] px-4 py-2.5 rounded-xl border text-xs font-semibold shadow-lg no-print ${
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
