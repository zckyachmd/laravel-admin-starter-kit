import { createContext } from 'react';
import type { DirectoryPresenceStore } from './lib/directory-presence-store';

export const UserDirectoryPresenceContext = createContext<DirectoryPresenceStore | undefined>(undefined);
