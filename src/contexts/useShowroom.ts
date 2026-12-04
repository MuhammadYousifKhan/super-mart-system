import { useContext } from 'react';
import { ShowroomContext } from './ShowroomContextValue';

/** Showroom data, derived balances and every action (see src/data/actions.ts). */
export function useShowroom() {
  const context = useContext(ShowroomContext);
  if (!context) throw new Error('useShowroom must be used within ShowroomProvider');
  return context;
}
