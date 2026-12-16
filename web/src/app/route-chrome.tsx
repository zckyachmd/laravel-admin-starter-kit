import { createContext, useContext, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Outlet, useLocation, useNavigation, useNavigationType } from 'react-router';
import { useAuthLocale } from '@/locales/auth-language';
import { authCopy } from '@/locales/auth';
import { diagnosticsTitle } from '@/locales/diagnostics';
import { invitationCopy } from '@/locales/invitations';
import { teamInvitationCopy } from '@/locales/team-invitations';
import { settingsTitle } from '@/locales/settings';
import { startupCopy } from '@/locales/startup';
import { workspaceCopy } from '@/locales/workspace';
import { activityCopy } from '@/locales/activity';
import { usersTitle } from '@/locales/users';
import { workspacePaths } from './portal-paths';
import { portalToolsCopy } from '@/locales/portal-tools';
import { Toaster } from '@/components/ui/sonner';
import './route-chrome.css';

const appName = 'Laravel Portal Starter Kit';
type WorkspaceTitle = { locationKey: string; title: string };
const WorkspaceTitleContext = createContext<Dispatch<SetStateAction<WorkspaceTitle | null>> | null>(null);

export function useWorkspaceTitle(title: string) {
  const setWorkspaceTitle = useContext(WorkspaceTitleContext);
  const { key: locationKey } = useLocation();

  useEffect(() => {
    if (!setWorkspaceTitle) return;
    const current = { locationKey, title };
    setWorkspaceTitle(current);
    return () => setWorkspaceTitle((previous) => previous === current ? null : previous);
  }, [locationKey, setWorkspaceTitle, title]);
}

export function RouteChrome() {
  const { pathname, search, key } = useLocation();
  const [workspaceTitle, setWorkspaceTitle] = useState<WorkspaceTitle | null>(null);
  const [routeProgress, setRouteProgress] = useState({ pathname, changed: false });
  const navigationType = useNavigationType();
  // An automatic entry redirect belongs to the existing boot bar, not a new completion.
  if (routeProgress.pathname !== pathname) setRouteProgress({ pathname, changed: navigationType !== 'REPLACE' });
  const navigation = useNavigation();
  const locale = useAuthLocale(new URLSearchParams(search).get('lang'));
  const path = pathname.replace(/\/$/, '') || '/';
  const titles: Record<string, string> = {
    '/': authCopy[locale].signIn,
    [workspacePaths.login]: authCopy[locale].signIn,
    [workspacePaths.forgotPassword]: locale === 'id' ? 'Lupa Kata Sandi' : 'Forgot Password',
    [workspacePaths.resetPassword]: locale === 'id' ? 'Atur Ulang Kata Sandi' : 'Reset Password',
    [workspacePaths.teamInvitation]: teamInvitationCopy[locale].title,
    [workspacePaths.invitation]: invitationCopy[locale].title,
    [workspacePaths.dashboard]: workspaceCopy[locale].dashboard,
    [workspacePaths.users]: usersTitle[locale],
    [workspacePaths.activity]: activityCopy[locale].title,
    [workspacePaths.account]: portalToolsCopy[locale].account,
    [workspacePaths.help]: portalToolsCopy[locale].help,
    [workspacePaths.settings]: settingsTitle[locale],
    [workspacePaths.diagnostics]: diagnosticsTitle[locale],
  };
  const pageTitle = workspaceTitle?.locationKey === key ? workspaceTitle.title
    : titles[path] ?? startupCopy[locale].pageUnavailable;
  const title = pageTitle + ' - ' + appName;
  useEffect(() => { document.title = title; }, [title]);

  const pending = navigation.state !== 'idle' && navigation.location?.pathname !== pathname;
  // Search-only changes (e.g. changing language) keep both the page and bar mounted.
  return <>
    <div aria-hidden="true" key={pathname}
      className="portal-route-progress" data-state={pending ? 'pending' : routeProgress.changed ? 'settled' : 'idle'} />
    <WorkspaceTitleContext value={setWorkspaceTitle}><Outlet /></WorkspaceTitleContext>
    <Toaster />
  </>;
}
