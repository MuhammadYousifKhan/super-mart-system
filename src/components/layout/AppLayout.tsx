import { ReactNode, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CloudOff } from 'lucide-react';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { sync } = useShowroom();
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setMenuOpen(false), [pathname]);

  if (!user) return <>{children}</>;

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setMenuOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          {sync.mode === 'cloud' && sync.neverSynced && (
            <div className="flex items-center gap-2 border-b border-warning/20 bg-warning/10 px-6 py-2 text-[13px] font-medium text-warning">
              <CloudOff className="h-4 w-4" />
              {sync.server === 'needs-setup'
                ? 'The cloud database is not set up yet: run SHOWROOM_SETUP.sql in Supabase (see README).'
                : 'First start on this device: connect to the internet once to download the showroom data.'}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
