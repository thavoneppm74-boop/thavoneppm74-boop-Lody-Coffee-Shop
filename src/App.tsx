import React, { useEffect, useRef, useState } from 'react';
import { CafeProvider, useCafe } from './context/CafeContext';
import { AlertJumpTarget, AppView, StationType } from './types/cafe';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { LayoutShell } from './components/LayoutShell';
import { PublicOrderingView } from './components/PublicOrderingView';
import { CustomerDisplayView } from './components/CustomerDisplayView';
import { PublicTableMonitorView } from './components/PublicTableMonitorView';
import { PosView } from './components/PosView';
import { TablesView } from './components/TablesView';
import { KdsView } from './components/KdsView';
import { RecipesView } from './components/RecipesView';
import { MembersView } from './components/MembersView';
import { PromotionsView } from './components/PromotionsView';
import { MenuView } from './components/MenuView';
import { InventoryView } from './components/InventoryView';
import { OnlineOrdersView } from './components/OnlineOrdersView';
import { DashboardView } from './components/DashboardView';
import { FinanceView } from './components/FinanceView';
import { EmployeesView } from './components/EmployeesView';
import { SettingsView } from './components/SettingsView';
import {
  isPublicShareableOrigin,
  saveLocalPublicShareOrigin,
} from './utils/shareLinks';
import { attachAutoAudioUnlock } from './utils/soundAlerts';

interface InitialRouteConfig {
  view: AppView;
  wantsStaffPortal: boolean;
  branchId: string | null;
  kdsStation: 'all' | StationType;
  kdsKiosk: boolean;
  kdsDisplayOnly: boolean;
}

function parseInitialRoute(): InitialRouteConfig {
  try {
    const params = new URLSearchParams(window.location.search);
    const order = params.get('order');
    const viewParam = (params.get('view') || params.get('mode') || '').toLowerCase();
    const branchId = params.get('branch') || null;
    const stationParam = (params.get('station') || '').toLowerCase();
    const kdsStation: 'all' | StationType =
      stationParam === 'kitchen' || stationParam === 'bar' || stationParam === 'dessert'
        ? stationParam
        : 'all';
    const kdsKiosk = params.get('kiosk') === '1' || params.get('kiosk') === 'true';
    const kdsDisplayOnly =
      params.get('displayOnly') === '1' || params.get('displayOnly') === 'true';
    const normalizedPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();

    if (
      viewParam === 'customer_display' ||
      viewParam === 'customer-display' ||
      normalizedPath === '/customer-display'
    ) {
      return {
        view: 'customer_display',
        wantsStaffPortal: false,
        branchId,
        kdsStation: 'all',
        kdsKiosk: false,
        kdsDisplayOnly: false,
      };
    }

    if (
      viewParam === 'tables_display' ||
      viewParam === 'tables-display' ||
      viewParam === 'table_monitor' ||
      normalizedPath === '/tables-display'
    ) {
      return {
        view: 'tables_display',
        wantsStaffPortal: false,
        branchId,
        kdsStation: 'all',
        kdsKiosk: false,
        kdsDisplayOnly: false,
      };
    }

    if (viewParam === 'kds' || normalizedPath === '/kds') {
      return {
        view: 'kds',
        wantsStaffPortal: true,
        branchId,
        kdsStation,
        kdsKiosk: kdsKiosk || normalizedPath === '/kds',
        kdsDisplayOnly,
      };
    }

    const isStorefront =
      order === '1' ||
      order === 'true' ||
      viewParam === 'storefront' ||
      viewParam === 'order' ||
      normalizedPath === '/order' ||
      normalizedPath === '/menu' ||
      normalizedPath === '/storefront';

    const isDashboard = viewParam === 'dashboard' || normalizedPath === '/dashboard';

    return {
      view: isStorefront ? 'storefront' : isDashboard ? 'dashboard' : 'pos',
      wantsStaffPortal: !isStorefront,
      branchId,
      kdsStation: 'all',
      kdsKiosk: false,
      kdsDisplayOnly: false,
    };
  } catch {
    return {
      view: 'pos',
      wantsStaffPortal: true,
      branchId: null,
      kdsStation: 'all',
      kdsKiosk: false,
      kdsDisplayOnly: false,
    };
  }
}

const AppContent: React.FC = () => {
  const {
    authReady,
    userProfile,
    hasPermission,
    branches,
    setActiveBranchId,
    settings,
    saveBusinessSettings,
  } = useCafe();
  const [initialRoute] = useState<InitialRouteConfig>(() => parseInitialRoute());
  const [activeView, setActiveView] = useState<AppView>(initialRoute.view);
  const [wantsStaffPortal, setWantsStaffPortal] = useState(initialRoute.wantsStaffPortal);
  const [kdsKioskMode, setKdsKioskMode] = useState(initialRoute.kdsKiosk);
  const [posTableId, setPosTableId] = useState<string | null>(null);
  const [posOrderId, setPosOrderId] = useState<string | null>(null);
  const [posOnlineOrderId, setPosOnlineOrderId] = useState<string | null>(null);
  const [posReservationId, setPosReservationId] = useState<string | null>(null);
  const [posEnterSignal, setPosEnterSignal] = useState<number>(0);
  const [kdsEnterSignal, setKdsEnterSignal] = useState<number>(0);
  const [kdsHighlightTicketId, setKdsHighlightTicketId] = useState<string | null>(null);
  const [onlineHighlightOrderId, setOnlineHighlightOrderId] = useState<string | null>(null);
  const [onlineHighlightResId, setOnlineHighlightResId] = useState<string | null>(null);
  const [inventoryHighlightId, setInventoryHighlightId] = useState<string | null>(null);
  const [recipeProductId, setRecipeProductId] = useState<string | null>(null);
  const appliedUrlBranchRef = useRef(false);
  const syncedPublicUrlRef = useRef(false);

  useEffect(() => {
    return attachAutoAudioUnlock();
  }, []);

  useEffect(() => {
    if (appliedUrlBranchRef.current || !initialRoute.branchId || branches.length === 0) return;
    if (!branches.some((b) => b.id === initialRoute.branchId)) return;
    if (userProfile && userProfile.role !== 'owner' && userProfile.branchId !== 'all') {
      appliedUrlBranchRef.current = true;
      return;
    }
    appliedUrlBranchRef.current = true;
    setActiveBranchId(initialRoute.branchId);
  }, [initialRoute.branchId, branches, userProfile, setActiveBranchId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const origin = window.location.origin.replace(/\/+$/, '');
    if (!isPublicShareableOrigin(origin)) return;
    saveLocalPublicShareOrigin(origin);
    if (syncedPublicUrlRef.current || !userProfile) return;
    const canEditSettings = userProfile.role === 'owner' || hasPermission('settings', 'edit');
    if (!canEditSettings) return;
    if (settings.printerConfig?.publicShareUrl === origin) {
      syncedPublicUrlRef.current = true;
      return;
    }
    syncedPublicUrlRef.current = true;
    void saveBusinessSettings({
      printerConfig: {
        ...(settings.printerConfig || {}),
        publicShareUrl: origin,
      },
    }).catch(() => {});
  }, [userProfile, hasPermission, settings.printerConfig, saveBusinessSettings]);

  useEffect(() => {
    const isStorefront =
      activeView === 'storefront' ||
      (!userProfile &&
        !wantsStaffPortal &&
        activeView !== 'customer_display' &&
        activeView !== 'tables_display');
    document.title =
      activeView === 'customer_display'
        ? 'Customer Display · Lody Coffee Shop'
        : activeView === 'tables_display'
        ? 'Live Table Availability · Lody Coffee Shop'
        : 'Lody Coffee Shop';
    const manifestEl = document.querySelector('link[rel="manifest"]');
    if (manifestEl) {
      const targetHref = isStorefront ? '/manifest-menu.webmanifest' : '/manifest.webmanifest';
      if (manifestEl.getAttribute('href') !== targetHref) {
        manifestEl.setAttribute('href', targetHref);
      }
    }
  }, [activeView, userProfile, wantsStaffPortal]);

  useEffect(() => {
    if (!userProfile) return;
    if (
      activeView === 'storefront' ||
      activeView === 'customer_display' ||
      activeView === 'tables_display'
    ) {
      return;
    }
    const priority: { view: AppView; module: Parameters<typeof hasPermission>[0] }[] = [
      { view: 'pos', module: 'pos' },
      { view: 'kds', module: 'kds' },
      { view: 'tables', module: 'tables' },
      { view: 'recipes', module: 'recipes' },
      { view: 'members', module: 'members' },
      { view: 'dashboard', module: 'dashboard' },
    ];
    const currentPermModule =
      activeView === 'promotions' ? 'menu' : (activeView as Parameters<typeof hasPermission>[0]);
    if (hasPermission(currentPermModule, 'view')) return;
    const firstAllowed = priority.find((p) => hasPermission(p.module, 'view'));
    if (firstAllowed) setActiveView(firstAllowed.view);
  }, [userProfile, activeView, hasPermission]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center text-sm font-semibold text-[#5C665E]">
        ກຳລັງເຊື່ອມຕໍ່ລະບົບ Lody Coffee Shop...
      </div>
    );
  }

  if (activeView === 'customer_display') {
    return (
      <CustomerDisplayView
        initialBranchId={initialRoute.branchId}
        onOpenStaffPortal={() => {
          setWantsStaffPortal(true);
          setActiveView('pos');
        }}
      />
    );
  }

  if (activeView === 'tables_display') {
    return (
      <PublicTableMonitorView
        initialBranchId={initialRoute.branchId}
        onOpenStaffPortal={() => {
          setWantsStaffPortal(true);
          setActiveView('pos');
        }}
      />
    );
  }

  if (activeView === 'storefront' || (!userProfile && !wantsStaffPortal)) {
    return (
      <PublicOrderingView
        onOpenStaffPortal={() => {
          setWantsStaffPortal(true);
          if (userProfile) setActiveView('pos');
        }}
      />
    );
  }

  if (!userProfile) {
    return (
      <AuthGate
        kdsNotice={activeView === 'kds'}
        onBackStorefront={() => {
          setWantsStaffPortal(false);
          setActiveView('storefront');
        }}
      />
    );
  }

  const jumpToRecipe = (productId: string) => {
    setRecipeProductId(productId);
    setActiveView('recipes');
  };

  const jumpToPosTable = (tableId: string) => {
    setPosOrderId(null);
    setPosOnlineOrderId(null);
    setPosReservationId(null);
    setPosTableId(tableId);
    setActiveView('pos');
  };

  const jumpToPosOrder = (orderId: string) => {
    setPosTableId(null);
    setPosOnlineOrderId(null);
    setPosReservationId(null);
    setPosOrderId(orderId);
    setActiveView('pos');
  };

  const handleNavigateAlert = (target: AlertJumpTarget) => {
    if (target.view === 'pos') {
      setPosTableId(null);
      if (target.onlineOrderId) {
        setPosOrderId(null);
        setPosReservationId(null);
        setPosOnlineOrderId(target.onlineOrderId);
      } else if (target.reservationId) {
        setPosOrderId(null);
        setPosOnlineOrderId(null);
        setPosReservationId(target.reservationId);
      } else if (target.posOrderId) {
        setPosOnlineOrderId(null);
        setPosReservationId(null);
        setPosOrderId(target.posOrderId);
      }
      setActiveView('pos');
      return;
    }

    if (target.view === 'kds') {
      setKdsHighlightTicketId(target.kdsTicketId || null);
      if (!target.kdsTicketId) {
        setKdsEnterSignal((s) => s + 1);
      }
      setActiveView('kds');
      return;
    }

    if (target.view === 'online_orders') {
      setOnlineHighlightOrderId(target.onlineOrderId || null);
      setOnlineHighlightResId(target.reservationId || null);
      setActiveView('online_orders');
      return;
    }

    if (target.view === 'inventory') {
      setInventoryHighlightId(target.ingredientId || null);
      setActiveView('inventory');
      return;
    }

    setActiveView(target.view);
  };

  if (activeView === 'kds' && kdsKioskMode && hasPermission('kds', 'view')) {
    return (
      <KdsView
        onOpenOrderInPos={jumpToPosOrder}
        initialStation={initialRoute.kdsStation}
        initialKiosk
        initialDisplayOnly={initialRoute.kdsDisplayOnly}
        onExitKiosk={() => {
          setKdsKioskMode(false);
          setKdsEnterSignal((s) => s + 1);
        }}
      />
    );
  }

  return (
    <LayoutShell
      activeView={activeView}
      onNavigateAlert={handleNavigateAlert}
      onSelectView={(nextView) => {
        if (nextView === 'pos') {
          setPosTableId(null);
          setPosOrderId(null);
          setPosOnlineOrderId(null);
          setPosReservationId(null);
          setPosEnterSignal((s) => s + 1);
        } else if (nextView === 'kds') {
          setKdsHighlightTicketId(null);
          setKdsEnterSignal((s) => s + 1);
        }
        setActiveView(nextView);
      }}
    >
      {activeView === 'pos' && (
        <PosView
          preselectedTableId={posTableId}
          preselectedOrderId={posOrderId}
          preselectedOnlineOrderId={posOnlineOrderId}
          preselectedReservationId={posReservationId}
          posEnterSignal={posEnterSignal}
          onClearPreselectedTable={() => setPosTableId(null)}
          onClearPreselectedOrder={() => setPosOrderId(null)}
          onClearPreselectedOnlineOrder={() => setPosOnlineOrderId(null)}
          onClearPreselectedReservation={() => setPosReservationId(null)}
          onOpenRecipe={jumpToRecipe}
        />
      )}
      {activeView === 'tables' && <TablesView onOpenTableInPos={jumpToPosTable} />}
      {activeView === 'kds' && (
        <KdsView
          onOpenOrderInPos={jumpToPosOrder}
          initialStation={initialRoute.kdsStation}
          initialDisplayOnly={initialRoute.kdsDisplayOnly}
          enterSignal={kdsEnterSignal}
          highlightTicketId={kdsHighlightTicketId}
          onClearHighlightTicket={() => setKdsHighlightTicketId(null)}
        />
      )}
      {activeView === 'recipes' && <RecipesView selectedProductId={recipeProductId} />}
      {activeView === 'members' && <MembersView />}
      {activeView === 'promotions' && <PromotionsView />}
      {activeView === 'menu' && <MenuView onOpenRecipe={jumpToRecipe} />}
      {activeView === 'inventory' && (
        <InventoryView
          highlightIngredientId={inventoryHighlightId}
          onClearHighlightIngredient={() => setInventoryHighlightId(null)}
        />
      )}
      {activeView === 'online_orders' && (
        <OnlineOrdersView
          onOpenTableInPos={jumpToPosTable}
          onOpenOrderInPos={jumpToPosOrder}
          highlightOnlineOrderId={onlineHighlightOrderId}
          highlightReservationId={onlineHighlightResId}
          onClearHighlight={() => {
            setOnlineHighlightOrderId(null);
            setOnlineHighlightResId(null);
          }}
        />
      )}
      {activeView === 'dashboard' && <DashboardView />}
      {activeView === 'finance' && <FinanceView />}
      {activeView === 'employees' && <EmployeesView />}
      {activeView === 'settings' && <SettingsView />}
    </LayoutShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <CafeProvider>
        <AppContent />
      </CafeProvider>
    </ErrorBoundary>
  );
}
