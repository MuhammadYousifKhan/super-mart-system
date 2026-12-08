import { memo, useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Banknote,
  BarChart3,
  Bike,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  Package,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom, useShowroomSync } from '@/contexts/useShowroom';
import type { Permissions } from '@/lib/showroom/permissions';
import { cn } from '@/lib/utils';
import appIcon from '@/assets/scooter-icon.svg';

interface NavItem {
  path: string;
  icon: LucideIcon;
  label: string;
  allow?: keyof Permissions;
  badge?: 'overdue' | 'registrations' | 'claims';
  end?: boolean;
}

const NAV: Array<{ title?: string; items: NavItem[] }> = [
  { items: [{ path: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' }] },
  {
    title: 'Sales',
    items: [
      { path: '/sale', icon: ShoppingCart, label: 'New sale / booking', allow: 'sell' },
      { path: '/sales', icon: ReceiptText, label: 'Sales & bookings', end: true },
      { path: '/installments', icon: CalendarClock, label: 'Installments', badge: 'overdue' },
      { path: '/registrations', icon: FileText, label: 'Registrations', badge: 'registrations' },
      { path: '/warranty', icon: ShieldCheck, label: 'Warranty claims', badge: 'claims' },
    ],
  },
  {
    title: 'Inventory',
    items: [
      { path: '/stock', icon: Bike, label: 'Stock', end: true },
      { path: '/purchases', icon: Package, label: 'Purchases', allow: 'purchase', end: true },
    ],
  },
  {
    title: 'Parties',
    items: [
      { path: '/customers', icon: Users, label: 'Customers' },
      { path: '/suppliers', icon: Truck, label: 'Suppliers', allow: 'purchase' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { path: '/expenses', icon: Banknote, label: 'Expenses', allow: 'addExpense' },
      { path: '/reports', icon: BarChart3, label: 'Reports', allow: 'viewReports' },
    ],
  },
  {
    title: 'System',
    items: [
      { path: '/import', icon: FileSpreadsheet, label: 'Excel import', allow: 'importData' },
      { path: '/activity', icon: History, label: 'Activity log', allow: 'viewActivityLog' },
      { path: '/settings', icon: Settings, label: 'Settings' },
    ],
  },
];

/** Ink-navy navigation rail. On phones it slides in from the left. */
export const Sidebar = memo(function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { can } = useAuth();
  const { settings, derived, data, branches, branchId } = useShowroom();

  // Only installments still to be paid are counted, not every installment ever made.
  const overdue = useMemo(() => {
    let n = 0;
    for (const i of derived.openInstallments.values()) if (derived.instFin.get(i.id)?.state === 'overdue') n++;
    return n;
  }, [derived]);
  const pendingRegs = useMemo(
    () => data.registrations.filter((r) => !r.isDeleted && r.status !== 'handed' && derived.saleById.get(r.saleId)?.status !== 'returned').length,
    [data.registrations, derived]
  );
  const openClaimCount = useMemo(() => data.warranty_claims.filter((c) => !c.isDeleted && c.status !== 'closed').length, [data.warranty_claims]);
  const badge = (b?: NavItem['badge']) => (b === 'overdue' ? overdue : b === 'registrations' ? pendingRegs : b === 'claims' ? openClaimCount : 0);
  const branchName = branches.find((b) => b.id === branchId)?.name;

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform duration-300 lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Brand */}
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/5 ring-1 ring-white/10">
            <img src={settings.logo || appIcon} alt="" className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-semibold leading-tight text-white">{settings.storeName}</p>
            <p className="truncate text-xs text-sidebar-muted">{branchName || 'Showroom POS'}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-sidebar-muted hover:bg-white/5 hover:text-white lg:hidden" aria-label="Close menu">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4 [scrollbar-color:rgb(255_255_255/0.15)_transparent]">
          {NAV.map((group, gi) => {
            const items = group.items.filter((i) => !i.allow || can[i.allow]);
            if (!items.length) return null;
            return (
              <div key={gi}>
                {group.title && (
                  <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-sidebar-muted/80">{group.title}</p>
                )}
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const count = badge(item.badge);
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        end={item.end}
                        onClick={onClose}
                        className={({ isActive }) =>
                          cn(
                            'group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] font-medium transition-colors',
                            isActive
                              ? 'bg-sidebar-accent text-white before:absolute before:left-0 before:top-2 before:h-5 before:w-[3px] before:rounded-r-full before:bg-sidebar-primary'
                              : 'text-sidebar-foreground/75 hover:bg-white/[0.04] hover:text-white'
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <item.icon
                              className={cn('h-[17px] w-[17px] shrink-0', isActive ? 'text-sidebar-primary' : 'text-sidebar-muted group-hover:text-sidebar-foreground')}
                              strokeWidth={1.9}
                            />
                            <span className="flex-1 truncate">{item.label}</span>
                            {count > 0 && (
                              <span
                                className={cn(
                                  'min-w-[20px] rounded-full px-1.5 py-px text-center text-[11px] font-semibold tabular-nums',
                                  item.badge === 'overdue' ? 'bg-red-500/90 text-white' : 'bg-amber-400/90 text-slate-950'
                                )}
                              >
                                {count}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="shrink-0 border-t border-sidebar-border px-5 py-3.5">
          <SyncFooter />
        </div>
      </aside>
    </>
  );
});

/** Connection line at the foot of the menu. Reads the sync status itself, so the menu is not re-drawn with it. */
function SyncFooter() {
  const { sync } = useShowroomSync();
  return (
    <div className="flex items-center gap-2 text-xs text-sidebar-muted">
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          sync.mode === 'local' ? 'bg-slate-400' : sync.live ? 'bg-emerald-400' : sync.online ? 'bg-sky-400' : 'bg-amber-400'
        )}
      />
      <span className="truncate">
        {sync.mode === 'local' ? 'Data on this device' : sync.live ? 'Cloud · live' : sync.online ? 'Cloud connected' : 'Offline · saving locally'}
      </span>
      <span className="ml-auto text-sidebar-muted/60">v2.0</span>
    </div>
  );
}
