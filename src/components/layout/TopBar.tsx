import { memo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Cloud,
  CloudOff,
  CloudUpload,
  HardDrive,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom, useShowroomSync } from '@/contexts/useShowroom';
import { useTheme } from '@/contexts/ThemeContext';
import type { SyncState } from '@/contexts/ShowroomContext';
import { ROLE_LABEL } from '@/lib/showroom/permissions';
import { UnitScanInput } from '@/components/showroom/UnitScanInput';
import { cn } from '@/lib/utils';

export const TopBar = memo(function TopBar({ onMenu }: { onMenu: () => void }) {
  const { user, logout, can } = useAuth();
  const { branches, branchId } = useShowroom();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const initials = (user?.fullName || user?.email || '?')
    .replace(/[^A-Za-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const branchName = branches.length > 1 ? branches.find((b) => b.id === branchId)?.name : undefined;

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-card px-4 md:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="Open menu">
        <Menu className="h-5 w-5" />
      </Button>

      <div className="min-w-0 flex-1 md:max-w-md">
        <UnitScanInput
          statuses={['in_stock', 'booked', 'sold_due', 'sold_paid', 'returned']}
          placeholder="Find a scooter by chassis or motor no."
          onSelect={(u) => navigate(`/stock/units/${u.id}`)}
          className="[&_input]:h-9 [&_input]:bg-muted/60 [&_input]:font-sans [&_input]:normal-case [&_input]:shadow-none [&_input:focus]:bg-card"
        />
      </div>

      <div className="ml-auto flex items-center gap-1.5 md:gap-2">
        <SyncStatus />
        {can.sell && pathname !== '/sale' && pathname !== '/dashboard' && (
          <Button size="sm" className="hidden h-9 sm:inline-flex" onClick={() => navigate('/sale')}>
            <Plus className="h-4 w-4" /> New sale
          </Button>
        )}
        <Button variant="ghost" size="icon" onClick={toggle} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
          {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-emerald-500 text-[12px] font-semibold text-white ring-2 ring-card">
                {initials}
              </span>
              <span className="hidden min-w-0 md:block">
                <span className="block max-w-[140px] truncate text-[13px] font-semibold leading-tight">{user?.fullName}</span>
                <span className="block text-xs leading-tight text-muted-foreground">
                  {user ? ROLE_LABEL[user.role] : ''}
                  {branchName ? ` · ${branchName}` : ''}
                </span>
              </span>
              <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground md:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="font-normal">
              <p className="text-sm font-semibold">{user?.fullName}</p>
              <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate('/settings?tab=account')}>
              <UserRound className="mr-2 h-4 w-4" /> My account
            </DropdownMenuItem>
            {can.manageSettings && (
              <DropdownMenuItem onSelect={() => navigate('/settings')}>
                <Settings className="mr-2 h-4 w-4" /> Settings
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={logout} className="text-destructive focus:bg-destructive/10 focus:text-destructive">
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
});

/** Reads the sync status itself, so the top bar is not re-drawn every time a sync starts or ends. */
function SyncStatus() {
  const { sync, syncNow } = useShowroomSync();
  return <SyncPill status={sync} onSync={() => void syncNow()} />;
}

/** Where cloud sync stands, with details and "Sync now". */
function SyncPill({ status, onSync }: { status: SyncState; onSync: () => void }) {
  const n = (count: number) => `${count} change${count === 1 ? '' : 's'}`;
  let tone = 'text-success bg-success/10';
  let icon = <Cloud className="h-3.5 w-3.5" />;
  let label = 'Synced';
  let detail = status.live
    ? 'Live with other devices'
    : status.lastSyncedAt
      ? `Updated ${formatDistanceToNow(new Date(status.lastSyncedAt), { addSuffix: true })}`
      : 'Syncs automatically';

  if (status.mode === 'local') {
    tone = 'text-muted-foreground bg-muted';
    icon = <HardDrive className="h-3.5 w-3.5" />;
    label = 'Local';
    detail = 'Data is saved on this device only. Connect Supabase in .env to share it between PCs, tablets and phones.';
  } else if (status.server === 'needs-setup') {
    tone = 'text-warning bg-warning/10';
    icon = <AlertTriangle className="h-3.5 w-3.5" />;
    label = 'Setup needed';
    detail = 'Run SHOWROOM_SETUP.sql in the Supabase SQL editor. Changes are kept on this device until then.';
  } else if (status.syncing) {
    tone = 'text-primary bg-primary/10';
    icon = <RefreshCw className="h-3.5 w-3.5 animate-spin" />;
    label = 'Syncing';
    detail = status.pending > 0 ? `Uploading ${n(status.pending)}` : 'Checking for updates';
  } else if (!status.online || status.server === 'unreachable') {
    tone = 'text-warning bg-warning/10';
    icon = <CloudOff className="h-3.5 w-3.5" />;
    label = 'Offline';
    detail = status.pending > 0 ? `${n(status.pending)} saved here, will upload when online` : 'Working on this device';
  } else if (status.failed > 0) {
    tone = 'text-destructive bg-destructive/10';
    icon = <AlertTriangle className="h-3.5 w-3.5" />;
    label = `${status.failed} not synced`;
    detail = 'The server refused some changes. See Settings > Data & sync.';
  } else if (status.pending > 0) {
    tone = 'text-warning bg-warning/10';
    icon = <CloudUpload className="h-3.5 w-3.5" />;
    label = `${status.pending} pending`;
    detail = 'Uploading automatically';
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn('hidden h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-opacity hover:opacity-80 sm:flex', tone)}>
          {icon}
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="flex items-start gap-3">
          <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tone)}>{icon}</span>
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold">{status.mode === 'local' ? 'Local mode' : 'Cloud sync'}</p>
            <p className="text-xs text-muted-foreground">{detail}</p>
            {status.lastError && status.mode === 'cloud' && <p className="break-words text-xs text-destructive">{status.lastError}</p>}
          </div>
        </div>
        {status.mode === 'cloud' && (
          <Button size="sm" variant="outline" className="mt-3 w-full" onClick={onSync} disabled={status.syncing}>
            {status.syncing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Sync now
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
