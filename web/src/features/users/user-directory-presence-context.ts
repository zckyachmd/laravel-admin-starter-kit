import { createContext } from 'react';
import type { DisplayPresence } from './hooks/use-directory-presence';

// The detail outlet reads the same presence snapshot as its directory backdrop.
export const UserDirectoryPresenceContext = createContext<ReadonlyMap<number, DisplayPresence>>(new Map());
