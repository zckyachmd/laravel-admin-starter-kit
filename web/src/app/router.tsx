import { ErrorLayout } from '@/layouts/error-layout';
import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { PortalLink, PortalRedirect, createPortalBrowserHistory, parsePortalSearch, stringifyPortalSearch, usePortalLocation, usePortalSearchParams } from '@/lib/portal-routing';
import { RegistrationPage } from '@/features/auth/pages/registration-page';
import { consumeRegistrationFragment } from '@/features/auth/api/registration-api';
import { AuthPage, AuthScreen, PasswordRecoveryPage, useAuthSession, type AuthSession } from '../features/auth';
import { consumeInvitationLocation } from '../features/invitations';
import { TeamInvitationPage } from '../features/invitations/pages/team-invitation-page';
import { parseLocale, type Locale } from '@/locales';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { hasAccountEmailLink, consumeAccountEmailFragment } from '@/features/account/api/account-email';
import { teamInvitationCopy } from '@/locales/team-invitations';
import { errorPagesCopy } from '@/locales/error-pages';
import { Button } from '@/components/ui/button';
import { ArrowLeftIcon, RefreshCwIcon } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { configurePortalPaths, workspacePaths } from './portal-paths';
import { Workspace } from './portal-workspace';
import { RouteChrome } from './route-chrome';
import { createWorkspaceRoutes } from './workspace-routes';

const GuestSessionContext = createContext<AuthSession | null>(null);

// Keep the guest session check alive across recovery routes. A path transition
// still rechecks the server, but a verified guest does not flash the startup gate.
function GuestSessionLayout() {
  const { pathname, state } = usePortalLocation();
  const notice = pathname === workspacePaths.login ? state?.notice : undefined;
  const signedOutNotice = notice === 'expired' || notice === 'passwordChanged' || notice === 'authenticatorEnabled' ? notice : undefined;
  const auth = useAuthSession(signedOutNotice, pathname);
  return <GuestSessionContext value={auth}><Outlet /></GuestSessionContext>;
}

function useEntryLocale(syncSignIn = false) {
  const [search, setSearch] = usePortalSearchParams();
  const { state } = usePortalLocation();
  const language = parseLocale(search.get('lang'));
  const preferred = useAuthLocale(undefined);
  const locale = language ?? preferred;
  const previous = useRef(preferred);
  useLayoutEffect(() => {
    const changed = previous.current !== preferred;
    previous.current = preferred;
    if (!syncSignIn || !changed || !language || language === preferred) return;
    setSearch((current) => {
      const params = new URLSearchParams(current);
      params.set('lang', preferred);
      return params;
    }, { replace: true, state });
  }, [language, preferred, setSearch, state, syncSignIn]);
  const query = language ? `?lang=${language}` : '';

  function changeLocale(next: Locale) {
    rememberAuthLocale(next);
    if (!language) return;
    setSearch((current) => {
      const params = new URLSearchParams(current);
      params.set('lang', next);
      return params;
    }, { replace: true, state });
  }

  return { locale, query, changeLocale };
}

function LoginEntry() {
  const { locale, query, changeLocale } = useEntryLocale(!hasAccountEmailLink());
  const auth = useContext(GuestSessionContext);
  if (!auth) throw new Error('Sign-in requires its guest session route');
  const destination = hasAccountEmailLink() ? workspacePaths.account : workspacePaths.dashboard;
  return <AuthScreen auth={auth} locale={locale} onChangeLocale={changeLocale}
    renderWorkspace={() => <PortalRedirect to={destination + query} replace />} />;
}

function WorkspaceEntry() {
  const { locale, query, changeLocale } = useEntryLocale();
  return <AuthPage locale={locale} onChangeLocale={changeLocale}
    signedOutView={(notice) => <PortalRedirect to={workspacePaths.login + query} state={notice ? { notice } : null} replace />}
    renderWorkspace={(state) => <Workspace key={state.identity.id} {...state} locale={locale} />} />;
}

let initialTeamInvitationToken: string | undefined;

function TeamInvitationEntry() {
  const [query, setQuery] = usePortalSearchParams();
  const locale = useAuthLocale(query.get('lang'));
  return <TeamInvitationPage locale={locale} token={initialTeamInvitationToken} clearToken={() => { initialTeamInvitationToken = undefined; }}
    onChangeLocale={(lang) => {
      rememberAuthLocale(lang);
      if (parseLocale(query.get('lang'))) setQuery((current) => {
        const params = new URLSearchParams(current);
        params.set('lang', lang);
        return params;
      }, { replace: true });
    }} />;
}

function UnavailablePage({ notFound = false }: { notFound?: boolean }) {
  const { locale, query, changeLocale } = useEntryLocale();
  return <ErrorLayout locale={locale} onChangeLocale={changeLocale} kind={notFound ? 'notFound' : 'disabled'}
    action={<PortalLink className="ui-button error-layout-action" replace to={workspacePaths.login + query}>
      <ArrowLeftIcon size={16} aria-hidden="true" />{errorPagesCopy[locale].back}
    </PortalLink>} />;
}

function RuntimeErrorPage() {
  const { locale, changeLocale } = useEntryLocale();
  return <ErrorLayout locale={locale} onChangeLocale={changeLocale} kind="runtime"
    action={<Button className="error-layout-action" onClick={() => window.location.reload()}>
      <RefreshCwIcon size={16} aria-hidden="true" />{errorPagesCopy[locale].retry}
    </Button>} />;
}

function PortalEntry() {
  const [query] = usePortalSearchParams();
  const language = parseLocale(query.get('lang'));
  return <PortalRedirect to={workspacePaths.login + (language ? `?lang=${language}` : '')} replace />;
}

export function createPortalRouter() {
  const capabilities = authCapabilities();
  configurePortalPaths(capabilities.portal_prefix);
  consumeAccountEmailFragment(workspacePaths.account);
  consumeRegistrationFragment(workspacePaths.login);
  // Strip recovery and invitation material before the router retains its initial location.
  initialTeamInvitationToken = consumeInvitationLocation(window.location, window.history, workspacePaths.teamInvitation);
  if (capabilities.password_recovery === 'off' && window.location.pathname === workspacePaths.resetPassword && window.location.hash) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }

  const root = createRootRoute({
    component: RouteChrome,
    errorComponent: RuntimeErrorPage,
    notFoundComponent: () => <UnavailablePage notFound />,
  });
  const guest = createRoute({ getParentRoute: () => root, id: 'guest', component: GuestSessionLayout });
  const workspace = createRoute({ getParentRoute: () => root, id: 'workspace', component: WorkspaceEntry });
  const registration = capabilities.registration === true;
  const recovery = capabilities.password_recovery !== 'off';

  return createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: PortalEntry }),
      createRoute({ getParentRoute: () => root, path: workspacePaths.teamInvitation, component: TeamInvitationEntry,
        staticData: { portal: { title: (locale: Locale) => teamInvitationCopy[locale].title } } }),
      guest.addChildren([
        createRoute({ getParentRoute: () => guest, path: workspacePaths.register,
          component: registration ? RegistrationPage : () => <UnavailablePage />,
          staticData: registration ? { portal: { title: (locale: Locale) => locale === 'id' ? 'Daftar' : 'Create account' } } : undefined }),
        createRoute({ getParentRoute: () => guest, path: workspacePaths.login, component: LoginEntry }),
        createRoute({ getParentRoute: () => guest, path: workspacePaths.forgotPassword,
          component: recovery ? () => <PasswordRecoveryPage key="request" mode="request" /> : () => <UnavailablePage />,
          staticData: recovery ? { portal: { title: (locale: Locale) => locale === 'id' ? 'Lupa Kata Sandi' : 'Forgot Password' } } : undefined }),
        createRoute({ getParentRoute: () => guest, path: workspacePaths.resetPassword,
          component: recovery ? () => <PasswordRecoveryPage key="reset" mode="reset" /> : () => <UnavailablePage />,
          staticData: recovery ? { portal: { title: (locale: Locale) => locale === 'id' ? 'Atur Ulang Kata Sandi' : 'Reset Password' } } : undefined }),
      ]),
      workspace.addChildren(createWorkspaceRoutes(workspace)),
      createRoute({ getParentRoute: () => root, path: '$', component: () => <UnavailablePage notFound /> }),
    ]),
    history: createPortalBrowserHistory(),
    parseSearch: parsePortalSearch,
    stringifySearch: stringifyPortalSearch,
    trailingSlash: 'preserve',
    notFoundMode: 'root',
  });
}
