import { Suspense, lazy } from 'react';
import { Toaster } from '@/components/ui/toaster';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from '@/contexts/AuthContext';
import { useAuth } from '@/contexts/useAuth';
import { ShowroomProvider } from '@/contexts/ShowroomContext';
import { useShowroom } from '@/contexts/useShowroom';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageErrorBoundary } from '@/components/layout/PageErrorBoundary';
import type { Permissions } from '@/lib/showroom/permissions';
import Login from './pages/Login';
import NotFound from './pages/NotFound';

// Pages load on first visit, so the app opens quickly on phones and tablets.
const Dashboard = lazy(() => import('./pages/Dashboard'));
const NewSale = lazy(() => import('./pages/NewSale'));
const Sales = lazy(() => import('./pages/Sales'));
const SaleDetail = lazy(() => import('./pages/SaleDetail'));
const Installments = lazy(() => import('./pages/Installments'));
const Registrations = lazy(() => import('./pages/Registrations'));
const WarrantyClaims = lazy(() => import('./pages/WarrantyClaims'));
const Stock = lazy(() => import('./pages/Stock'));
const UnitDetail = lazy(() => import('./pages/UnitDetail'));
const Purchases = lazy(() => import('./pages/Purchases'));
const NewPurchase = lazy(() => import('./pages/NewPurchase'));
const PurchaseDetail = lazy(() => import('./pages/PurchaseDetail'));
const Customers = lazy(() => import('./pages/Customers'));
const CustomerDetail = lazy(() => import('./pages/CustomerDetail'));
const Suppliers = lazy(() => import('./pages/Suppliers'));
const SupplierDetail = lazy(() => import('./pages/SupplierDetail'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Reports = lazy(() => import('./pages/Reports'));
const ImportData = lazy(() => import('./pages/ImportData'));
const ActivityLog = lazy(() => import('./pages/ActivityLog'));
const Settings = lazy(() => import('./pages/Settings'));

const queryClient = new QueryClient();

function Loading({ text = 'Loading...' }: { text?: string }) {
  return <div className="flex h-screen items-center justify-center text-muted-foreground">{text}</div>;
}

/** Signed-in users only; `allow` names the permission the page needs (see lib/showroom/permissions.ts). */
function Protected({ children, allow }: { children: React.ReactNode; allow?: keyof Permissions }) {
  const { user, isLoading, can } = useAuth();
  const { ready } = useShowroom();
  const { pathname } = useLocation();
  if (isLoading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (!ready) return <Loading text="Opening showroom data..." />;
  if (allow && !can[allow]) return <Navigate to="/dashboard" replace />;
  return (
    <AppLayout>
      <PageErrorBoundary resetKey={pathname}>
        <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading...</div>}>{children}</Suspense>
      </PageErrorBoundary>
    </AppLayout>
  );
}

function AppRoutes() {
  const { user } = useAuth();
  const p = (el: React.ReactNode, allow?: keyof Permissions) => <Protected allow={allow}>{el}</Protected>;
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <Login />} />
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={p(<Dashboard />)} />
      <Route path="/sale" element={p(<NewSale />, 'sell')} />
      <Route path="/sales" element={p(<Sales />)} />
      <Route path="/sales/:id" element={p(<SaleDetail />)} />
      <Route path="/installments" element={p(<Installments />)} />
      <Route path="/registrations" element={p(<Registrations />)} />
      <Route path="/warranty" element={p(<WarrantyClaims />)} />
      <Route path="/stock" element={p(<Stock />)} />
      <Route path="/stock/units/:id" element={p(<UnitDetail />)} />
      <Route path="/purchases" element={p(<Purchases />, 'purchase')} />
      <Route path="/purchases/new" element={p(<NewPurchase />, 'purchase')} />
      <Route path="/purchases/:id" element={p(<PurchaseDetail />, 'purchase')} />
      <Route path="/customers" element={p(<Customers />)} />
      <Route path="/customers/:id" element={p(<CustomerDetail />)} />
      <Route path="/suppliers" element={p(<Suppliers />, 'purchase')} />
      <Route path="/suppliers/:id" element={p(<SupplierDetail />, 'purchase')} />
      <Route path="/expenses" element={p(<Expenses />, 'addExpense')} />
      <Route path="/reports" element={p(<Reports />, 'viewReports')} />
      <Route path="/import" element={p(<ImportData />, 'importData')} />
      <Route path="/activity" element={p(<ActivityLog />, 'viewActivityLog')} />
      <Route path="/settings" element={p(<Settings />)} />
      {/* Old address of the mart POS terminal. */}
      <Route path="/pos" element={<Navigate to="/sale" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AuthProvider>
            <ShowroomProvider>
              <AppRoutes />
            </ShowroomProvider>
          </AuthProvider>
        </HashRouter>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
