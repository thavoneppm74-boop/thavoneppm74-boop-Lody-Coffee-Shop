import React, { useEffect, useRef, useState } from 'react';
import { CafeProvider, useCafe } from './context/CafeContext';
import { AlertJumpTarget, AppView, StationType } from './types/cafe';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { LayoutShell } from './components/LayoutShell';
import { HomeLauncherView } from './components/HomeLauncherView';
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
import { VoiceAssistantProvider } from './components/VoiceCounterAssistant';
import {
  CustomerDisplayLauncherModal,
  DisplayScreenPreset,
} from './components/CustomerDisplayLauncherModal';
import { AppVoiceBridge, registerAppVoiceBridge } from './utils/voiceActionBus';
import {
  isPublicShareableOrigin,
  saveLocalPublicShareOrigin,
} from './utils/shareLinks';
import { attachAutoAudioUnlock } from './utils/soundAlerts';
import {
  clearViewDraft,
  DraftEntry,
  getAllDirtyDrafts,
  inspectContainerHasUnsavedForm,
  loadHomeIdleMinutes,
  markViewDraft,
  saveHomeIdleMinutes,
  subscribeHomeIdleMinutes,
  subscribeViewDrafts,
} from './utils/workspaceDraft';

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
      view: isStorefront ? 'storefront' : isDashboard ? 'dashboard' : 'home',
      wantsStaffPortal: !isStorefront,
      branchId,
      kdsStation: 'all',
      kdsKiosk: false,
      kdsDisplayOnly: false,
    };
  } catch {
    return {
      view: 'home',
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
    activeBranchId,
    setActiveBranchId,
    settings,
    saveBusinessSettings,
    categories,
    modifierGroups,
    products,
    tables,
    orders,
    onlineOrders,
    accounts,
    ingredients,
    savePosOrder,
    completeOrderPayment,
    recordCreditRepayment,
    cancelOrder,
    saveProduct,
    deleteProduct,
    saveCategory,
    deleteCategory,
    saveTable,
    deleteTable,
    updateTableStatus,
  } = useCafe();
  const [initialRoute] = useState<InitialRouteConfig>(() => parseInitialRoute());
  const [activeView, setActiveView] = useState<AppView>(initialRoute.view);
  const [mountedViews, setMountedViews] = useState<AppView[]>(() => {
    const v = initialRoute.view;
    if (
      v === 'home' ||
      v === 'storefront' ||
      v === 'customer_display' ||
      v === 'tables_display'
    ) {
      return [];
    }
    return [v];
  });
  const [unfinishedDrafts, setUnfinishedDrafts] = useState<DraftEntry[]>(() =>
    getAllDirtyDrafts()
  );
  const [idleMinutes, setIdleMinutes] = useState<number>(() => loadHomeIdleMinutes());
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
  const [voiceLauncherPreset, setVoiceLauncherPreset] = useState<DisplayScreenPreset | null>(null);
  const voiceNavRef = useRef<
    ((view: AppView, opts?: { tableId?: string; orderId?: string }) => void) | null
  >(null);
  const appliedUrlBranchRef = useRef(false);
  const syncedPublicUrlRef = useRef(false);
  const lastActivityRef = useRef<number>(Date.now());
  const viewRefs = useRef<Partial<Record<AppView, HTMLDivElement | null>>>({});
  const prevUidRef = useRef<string | null>(null);

  useEffect(() => {
    return attachAutoAudioUnlock();
  }, []);

  useEffect(() => {
    if (!userProfile) {
      registerAppVoiceBridge(null);
      return;
    }
    const bridge: AppVoiceBridge = {
      activeBranchId,
      activeView,
      settings,
      categories,
      modifierGroups,
      products,
      tables,
      orders,
      onlineOrders,
      accounts,
      ingredients,
      hasPermission,
      navigateView: (view, opts) => {
        voiceNavRef.current?.(view, opts);
      },
      openExternalLauncherModal: (preset) => {
        setVoiceLauncherPreset(preset || 'customer_display');
      },
      savePosOrder,
      completeOrderPayment,
      recordCreditRepayment,
      cancelOrder,
      saveProduct,
      deleteProduct,
      saveCategory,
      deleteCategory,
      saveTable,
      deleteTable,
      updateTableStatus,
    };
    registerAppVoiceBridge(bridge);
    return () => registerAppVoiceBridge(null);
  }, [
    userProfile,
    activeBranchId,
    activeView,
    settings,
    categories,
    modifierGroups,
    products,
    tables,
    orders,
    onlineOrders,
    accounts,
    ingredients,
    hasPermission,
    savePosOrder,
    completeOrderPayment,
    recordCreditRepayment,
    cancelOrder,
    saveProduct,
    deleteProduct,
    saveCategory,
    deleteCategory,
    saveTable,
    deleteTable,
    updateTableStatus,
  ]);

  useEffect(() => {
    const unsubDrafts = subscribeViewDrafts(() => setUnfinishedDrafts(getAllDirtyDrafts()));
    const unsubIdle = subscribeHomeIdleMinutes(setIdleMinutes);
    return () => {
      unsubDrafts();
      unsubIdle();
    };
  }, []);

  // Reset mounted views on sign-out / account switch so a new user lands cleanly on Home Launcher
  useEffect(() => {
    const uid = userProfile?.uid || null;
    if (prevUidRef.current && uid !== prevUidRef.current) {
      setMountedViews([]);
      getAllDirtyDrafts().forEach((d) => clearViewDraft(d.view));
      if (
        initialRoute.view !== 'kds' &&
        initialRoute.view !== 'customer_display' &&
        initialRoute.view !== 'tables_display' &&
        initialRoute.view !== 'storefront'
      ) {
        setActiveView('home');
      }
    }
    if (uid && !prevUidRef.current) {
      lastActivityRef.current = Date.now();
    }
    prevUidRef.current = uid;
  }, [userProfile?.uid, initialRoute.view]);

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
      activeView === 'home' ||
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
    if (firstAllowed) {
      setMountedViews([firstAllowed.view]);
      setActiveView(firstAllowed.view);
    } else {
      setActiveView('home');
    }
  }, [userProfile, activeView, hasPermission]);

  const syncDomDraftForView = (view: AppView) => {
    if (
      view === 'pos' ||
      view === 'home' ||
      view === 'storefront' ||
      view === 'customer_display' ||
      view === 'tables_display'
    ) {
      return;
    }
    const hasUnsaved = inspectContainerHasUnsavedForm(viewRefs.current[view] || null);
    if (hasUnsaved) {
      markViewDraft(view, true, {
        lo: 'ມີແບບຟອມປ້ອນຄ້າງໄວ້',
        en: 'Unfinished form open',
      });
    } else {
      clearViewDraft(view);
    }
  };

  const goToHomeLauncher = () => {
    if (
      activeView !== 'home' &&
      activeView !== 'storefront' &&
      activeView !== 'customer_display' &&
      activeView !== 'tables_display'
    ) {
      syncDomDraftForView(activeView);
      setMountedViews((prev) => (prev.includes(activeView) ? prev : [...prev, activeView]));
    }
    setActiveView('home');
  };

  // Global user activity tracking + idle auto-return to Home Launcher screensaver
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => {
      const now = Date.now();
      if (now - lastActivityRef.current > 1000) {
        lastActivityRef.current = now;
      }
    };
    window.addEventListener('pointerdown', bump, { passive: true, capture: true });
    window.addEventListener('keydown', bump, { passive: true, capture: true });
    window.addEventListener('wheel', bump, { passive: true, capture: true });
    window.addEventListener('touchstart', bump, { passive: true, capture: true });
    window.addEventListener('input', bump, { passive: true, capture: true });
    window.addEventListener('change', bump, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', bump, true);
      window.removeEventListener('keydown', bump, true);
      window.removeEventListener('wheel', bump, true);
      window.removeEventListener('touchstart', bump, true);
      window.removeEventListener('input', bump, true);
      window.removeEventListener('change', bump, true);
    };
  }, []);

  useEffect(() => {
    if (!userProfile || idleMinutes <= 0) return;
    if (
      activeView === 'home' ||
      activeView === 'storefront' ||
      activeView === 'customer_display' ||
      activeView === 'tables_display' ||
      (activeView === 'kds' && kdsKioskMode)
    ) {
      return;
    }
    const id = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= idleMinutes * 60_000) {
        if (activeView !== 'pos') {
          const hasUnsaved = inspectContainerHasUnsavedForm(viewRefs.current[activeView] || null);
          if (hasUnsaved) {
            markViewDraft(activeView, true, {
              lo: 'ມີແບບຟອມປ້ອນຄ້າງໄວ້',
              en: 'Unfinished form open',
            });
          } else {
            clearViewDraft(activeView);
          }
        }
        setMountedViews((prev) => (prev.includes(activeView) ? prev : [...prev, activeView]));
        setActiveView('home');
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [userProfile, idleMinutes, activeView, kdsKioskMode]);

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
          setActiveView('home');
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
          setActiveView('home');
        }}
      />
    );
  }

  if (activeView === 'storefront' || (!userProfile && !wantsStaffPortal)) {
    return (
      <PublicOrderingView
        onOpenStaffPortal={() => {
          setWantsStaffPortal(true);
          if (userProfile) setActiveView('home');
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

  const openWorkspaceView = (
    nextView: AppView,
    options?: { isResume?: boolean; fromSidebar?: boolean }
  ) => {
    lastActivityRef.current = Date.now();
    if (nextView === 'home') {
      goToHomeLauncher();
      return;
    }
    if (nextView === 'storefront') {
      setActiveView('storefront');
      return;
    }

    const dirtyViews = new Set(getAllDirtyDrafts().map((d) => d.view));
    setMountedViews((prev) => {
      const kept = prev.filter((v) => v === nextView || dirtyViews.has(v));
      if (!kept.includes(nextView)) kept.push(nextView);
      return kept;
    });

    if (!options?.isResume) {
      if (nextView === 'pos' && options?.fromSidebar) {
        setPosTableId(null);
        setPosOrderId(null);
        setPosOnlineOrderId(null);
        setPosReservationId(null);
        setPosEnterSignal((s) => s + 1);
      } else if (nextView === 'kds' && options?.fromSidebar) {
        setKdsHighlightTicketId(null);
        setKdsEnterSignal((s) => s + 1);
      }
    }

    setActiveView(nextView);
  };

  const handleDismissDraft = (view: AppView) => {
    clearViewDraft(view);
    setMountedViews((prev) => prev.filter((v) => v === activeView || v !== view));
  };

  const jumpToRecipe = (productId: string) => {
    setRecipeProductId(productId);
    openWorkspaceView('recipes');
  };

  const jumpToPosTable = (tableId: string) => {
    setPosOrderId(null);
    setPosOnlineOrderId(null);
    setPosReservationId(null);
    setPosTableId(tableId);
    openWorkspaceView('pos', { isResume: true });
  };

  const jumpToPosOrder = (orderId: string) => {
    setPosTableId(null);
    setPosOnlineOrderId(null);
    setPosReservationId(null);
    setPosOrderId(orderId);
    openWorkspaceView('pos', { isResume: true });
  };

  voiceNavRef.current = (view, opts) => {
    if (view === 'pos' && opts?.tableId) {
      jumpToPosTable(opts.tableId);
      return;
    }
    if (view === 'pos' && opts?.orderId) {
      jumpToPosOrder(opts.orderId);
      return;
    }
    openWorkspaceView(view, { isResume: true });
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
      openWorkspaceView('pos', { isResume: true });
      return;
    }

    if (target.view === 'kds') {
      setKdsHighlightTicketId(target.kdsTicketId || null);
      if (!target.kdsTicketId) {
        setKdsEnterSignal((s) => s + 1);
      }
      openWorkspaceView('kds', { isResume: true });
      return;
    }

    if (target.view === 'online_orders') {
      setOnlineHighlightOrderId(target.onlineOrderId || null);
      setOnlineHighlightResId(target.reservationId || null);
      openWorkspaceView('online_orders', { isResume: true });
      return;
    }

    if (target.view === 'inventory') {
      setInventoryHighlightId(target.ingredientId || null);
      openWorkspaceView('inventory', { isResume: true });
      return;
    }

    openWorkspaceView(target.view);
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
          openWorkspaceView('kds');
        }}
      />
    );
  }

  const renderSingleView = (view: AppView) => {
    if (view === 'pos') {
      return (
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
      );
    }
    if (view === 'tables') return <TablesView onOpenTableInPos={jumpToPosTable} />;
    if (view === 'kds') {
      return (
        <KdsView
          onOpenOrderInPos={jumpToPosOrder}
          initialStation={initialRoute.kdsStation}
          initialDisplayOnly={initialRoute.kdsDisplayOnly}
          enterSignal={kdsEnterSignal}
          highlightTicketId={kdsHighlightTicketId}
          onClearHighlightTicket={() => setKdsHighlightTicketId(null)}
        />
      );
    }
    if (view === 'recipes') return <RecipesView selectedProductId={recipeProductId} />;
    if (view === 'members') return <MembersView />;
    if (view === 'promotions') return <PromotionsView />;
    if (view === 'menu') return <MenuView onOpenRecipe={jumpToRecipe} />;
    if (view === 'inventory') {
      return (
        <InventoryView
          highlightIngredientId={inventoryHighlightId}
          onClearHighlightIngredient={() => setInventoryHighlightId(null)}
        />
      );
    }
    if (view === 'online_orders') {
      return (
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
      );
    }
    if (view === 'dashboard') return <DashboardView />;
    if (view === 'finance') return <FinanceView />;
    if (view === 'employees') return <EmployeesView />;
    if (view === 'settings') return <SettingsView />;
    return null;
  };

  return (
    <VoiceAssistantProvider>
      {activeView === 'home' && (
        <HomeLauncherView
          onOpenView={(v) => openWorkspaceView(v, { isResume: false })}
          onResumeView={(v) => openWorkspaceView(v, { isResume: true })}
          onDismissDraft={handleDismissDraft}
          onNavigateAlert={handleNavigateAlert}
          unfinishedDrafts={unfinishedDrafts}
          idleMinutes={idleMinutes}
          onChangeIdleMinutes={(mins) => {
            saveHomeIdleMinutes(mins);
            setIdleMinutes(mins);
            lastActivityRef.current = Date.now();
          }}
        />
      )}

      {mountedViews.length > 0 && (
        <div className={activeView === 'home' ? 'hidden' : ''} aria-hidden={activeView === 'home'}>
          <LayoutShell
            activeView={activeView}
            onGoHome={goToHomeLauncher}
            onNavigateAlert={handleNavigateAlert}
            onSelectView={(nextView) => openWorkspaceView(nextView, { fromSidebar: true })}
          >
            {mountedViews.map((v) => (
              <div
                key={v}
                ref={(el) => {
                  viewRefs.current[v] = el;
                }}
                className={activeView === v ? '' : 'hidden'}
                onInputCapture={() => {
                  window.setTimeout(() => syncDomDraftForView(v), 50);
                }}
                onChangeCapture={() => {
                  window.setTimeout(() => syncDomDraftForView(v), 50);
                }}
                onSubmitCapture={() => {
                  window.setTimeout(() => syncDomDraftForView(v), 250);
                }}
                onClickCapture={() => {
                  window.setTimeout(() => syncDomDraftForView(v), 220);
                }}
              >
                {renderSingleView(v)}
              </div>
            ))}
          </LayoutShell>
        </div>
      )}

      {voiceLauncherPreset && (
        <CustomerDisplayLauncherModal
          open={Boolean(voiceLauncherPreset)}
          onClose={() => setVoiceLauncherPreset(null)}
          initialPreset={voiceLauncherPreset}
        />
      )}
    </VoiceAssistantProvider>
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
