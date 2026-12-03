import { createContext } from 'react';
import type { ShowroomContextValue } from './ShowroomContext';

export const ShowroomContext = createContext<ShowroomContextValue | undefined>(undefined);
