import { createContext, useContext } from 'react';
import type { WorkspaceOutletContext } from './portal-workspace';

export const WorkspaceOutlet = createContext<WorkspaceOutletContext | null>(null);

export function useWorkspaceOutlet() {
  const value = useContext(WorkspaceOutlet);
  if (!value) throw new Error('This route requires the workspace');
  return value;
}
