import { AuthGate } from './components/AuthGate';
import { ConfirmModal } from './components/ConfirmModal';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinanceView } from './components/FinanceView';
import { InventoryView } from './components/InventoryView';
import { KdsView } from './components/KdsView';
import { LayoutShell } from './components/LayoutShell';
import { MenuView } from './components/MenuView';
import { OnlineOrdersView } from './components/OnlineOrdersView';
import { PosView } from './components/PosView';
import { PrintModal } from './components/PrintModal';
import { PublicOrderingView } from './components/PublicOrderingView';
import { PurchasingView } from './components/PurchasingView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { RecipesView } from './components/RecipesView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TablesView } from './components/TablesView';
import { CafeProvider, useCafe } from './context/CafeContext';

function AppContent() {
  const { accessStatus, activeView, appSurface } = useCafe();

  if (appSurface === 'online_store') {
    return <PublicOrderingView />;
  }

  if (accessStatus !== 'ready') {
    return <AuthGate />;
  }

  return (
    <>
      <LayoutShell>
        {activeView === 'dashboard' && <DashboardView />}
        {activeView === 'pos' && <PosView />}
        {activeView === 'tables' && <TablesView />}
        {activeView === 'kds' && <KdsView />}
        {activeView === 'menu' && <MenuView />}
        {activeView === 'recipes' && <RecipesView />}
        {activeView === 'inventory' && <InventoryView />}
        {activeView === 'purchasing' && <PurchasingView />}
        {activeView === 'finance' && <FinanceView />}
        {activeView === 'employees' && <EmployeesView />}
        {activeView === 'online_orders' && <OnlineOrdersView />}
        {activeView === 'reports' && <ReportsView />}
        {activeView === 'settings' && <SettingsView />}
      </LayoutShell>
      <ConfirmModal />
      <PrintModal />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CafeProvider>
        <AppContent />
        <OfflineIndicator />
      </CafeProvider>
    </ErrorBoundary>
  );
}
