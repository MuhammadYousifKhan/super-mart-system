import { useContext } from 'react';
import { ShowroomContext, ShowroomSyncContext } from './ShowroomContextValue';

/** Showroom data, derived balances and every action (see src/data/actions.ts). */
export function useShowroom() {
  const context = useContext(ShowroomContext);
  if (!context) throw new Error('useShowroom must be used within ShowroomProvider');
  return context;
}

/** Cloud sync status (online, syncing, pending changes). Kept apart from the data so it re-draws only its own readers. */
export function useShowroomSync() {
  const context = useContext(ShowroomSyncContext);
  if (!context) throw new Error('useShowroomSync must be used within ShowroomProvider');
  return context;
}
