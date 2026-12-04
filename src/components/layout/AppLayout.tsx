import { ReactNode, useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CloudOff } from 'lucide-react';
import { useAuth } from '@/contexts/useAuth';
import { useShowroomSync } from '@/contexts/useShowroom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setMenuOpen(false), [pathname]);

  const openMenu = useCallback(() => setMenuOpen(true), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  if (!user) return <>{children}</>;

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar open={menuOpen} onClose={closeMenu} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={openMenu} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          <FirstSyncBanner />
          {children}
        </main>
      </div>
    </div>
  );
}

/** Shown until this device has downloaded the showroom data once. Reads the sync status itself, so the page is not re-drawn with it. */
function FirstSyncBanner() {
  const { sync } = useShowroomSync();
  if (sync.mode !== 'cloud' || !sync.neverSynced) return null;
  return (
    <div className="flex items-center gap-2 border-b border-warning/20 bg-warning/10 px-6 py-2 text-[13px] font-medium text-warning">
      <CloudOff className="h-4 w-4" />
      {sync.server === 'needs-setup'
        ? 'The cloud database is not set up yet: run SHOWROOM_SETUP.sql in Supabase (see README).'
        : 'First start on this device: connect to the internet once to download the showroom data.'}
    </div>
  );
}
