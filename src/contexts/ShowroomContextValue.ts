import { createContext } from 'react';
import type { ShowroomContextValue, ShowroomSyncValue } from './ShowroomContext';

export const ShowroomContext = createContext<ShowroomContextValue | undefined>(undefined);

/**
 * Cloud sync status lives in its own context: it changes several times a minute (syncing, pending
 * counts), and only the few places that show it should re-draw, not every page.
 */
export const ShowroomSyncContext = createContext<ShowroomSyncValue | undefined>(undefined);
