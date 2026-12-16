import { prefersReducedMotion } from '@/lib/motion-preference';
import { AccountAvatar } from '@/components/account-avatar';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { BellIcon, BellOffIcon, LogOutIcon } from 'lucide-react';
import { AppLoadingScreen } from '@/components/app-loading-screen';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { themeOrigin, type ThemeOrigin } from '@/lib/theme-transition';
import type { Locale } from '@/locales';
import type { workspaceCopy } from '@/locales/workspace';
import { notificationsCopy } from '@/locales/notifications';
import { workspaceToolsCopy } from '@/locales/workspace-tools';
import { portalHref } from './portal-navigation';
import { PortalPopover } from './responsive-popover';
import './portal-shell.css';
import './account-menu.css';
import './portal-breadcrumb.css';

export type PortalNavigationSection = {
  label: string;
  items: { name: string; path: string; icon: ReactNode; children?: { name: string; path: string; icon?: ReactNode }[] }[];
};

const Icon = PortalNavIcon;

type Brand = { name: string; shortName?: string; tagline?: string; logo?: string };
const defaultBrand = {
  name: 'Laravel Portal Starter Kit',
  shortName: 'Laravel Portal',
  tagline: { en: 'Internal workspace', id: 'Ruang kerja internal' },
};

export function PortalNavIcon({ children, className }: { children: ReactNode; className?: string }) {
  return <svg className={className} aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

function BrandLockup({ brand, short }: { brand: Brand; short?: boolean }) {
  const [failedLogo, setFailedLogo] = useState<string>();
  return (
    <div className="portal-shell-brand" data-short={short || undefined}>
      <span className="portal-mark" aria-hidden="true">
        {brand.logo && brand.logo !== failedLogo
          ? <img src={brand.logo} alt="" onError={() => setFailedLogo(brand.logo)} />
          : brand.name.match(/\p{L}|\p{N}/u)?.[0].toUpperCase() ?? 'P'}
      </span>
      <span className="portal-shell-brand-copy"><strong tabIndex={0} title={brand.name} aria-label={brand.name}>{short ? brand.shortName ?? brand.name : brand.name}</strong>
        {brand.tagline && <small title={brand.tagline}>{brand.tagline}</small>}
      </span>
      <span className="portal-shell-brand-label" aria-hidden="true">{brand.name}</span>
    </div>
  );
}

const sidebarPreferenceKey = 'portal.sidebar.collapsed';

function readSidebarPreference(): boolean {
  try { return window.localStorage.getItem(sidebarPreferenceKey) === 'true'; }
  catch { return false; }
}

export function PortalLayout({ avatar,
  locale, loading, identity, labels: t, sections, languageQuery, breadcrumbParents, currentTitle,
  controlsDisabled, signingOut, signOut, children, alerts, brand = { ...defaultBrand, tagline: defaultBrand.tagline[locale] },
  command, notifications, unreadNotifications, notificationScope, onNotificationsOpen, teamSwitcher, footerActions, accountItems = [],
  changeTheme, theme = 'system', preferencesDisabled = false,
}: {
  avatar?: string; locale: Locale; loading: boolean; identity: { name: string; email: string };
  labels: (typeof workspaceCopy)[Locale]; sections: PortalNavigationSection[];
  languageQuery: string; breadcrumbParents: { label: string; path?: string }[]; currentTitle: string;
  controlsDisabled: boolean; signingOut: boolean; signOut: () => void; children: ReactNode; alerts?: ReactNode;
  brand?: Brand; command?: (mobile: { container: HTMLDivElement | null; closeDrawer: () => void; restoreFocus: () => void }) => ReactNode; notifications?: (onNavigate: () => void) => ReactNode; teamSwitcher?: ReactNode;
  unreadNotifications?: number; notificationScope?: string; onNotificationsOpen?: () => void;
  footerActions?: ReactNode; accountItems?: { name: string; path: string; icon?: ReactNode }[];
  changeTheme?: (origin: ThemeOrigin) => void;
  theme?: 'system' | 'light' | 'dark'; preferencesDisabled?: boolean;
}) {
  const id = useId();
  const { pathname, hash } = useLocation();
  const [collapsed, setCollapsed] = useState(readSidebarPreference);
  const [railMoving, setRailMoving] = useState(false);
  const [open, setOpen] = useState<string>();
  const [groups, setGroups] = useState<Record<string, boolean>>({});
  const [mobileCommandContainer, setMobileCommandContainer] = useState<HTMLDivElement | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const accountSlot = useRef<HTMLDivElement>(null);
  const cancelSignOut = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const drawerToggle = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLElement>(null);
  const notificationBadge = useRef<HTMLSpanElement>(null);
  const previousUnread = useRef<{ scope?: string; count?: number }>(undefined);
  useLayoutEffect(() => {
    const previous = previousUnread.current;
    previousUnread.current = { scope: notificationScope, count: unreadNotifications };
    if (!previous || previous.scope !== notificationScope || previous.count === undefined
      || unreadNotifications === undefined || unreadNotifications <= previous.count || prefersReducedMotion()
      || document.visibilityState !== 'visible' || !document.hasFocus()) return;

    const animation = notificationBadge.current?.animate([
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(-3px) scale(1.15)', offset: .34 },
      { transform: 'translateY(1px) scale(.96)', offset: .71 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 340, easing: 'ease-out' });
    return () => animation?.cancel();
  }, [notificationScope, unreadNotifications]);
  useLayoutEffect(() => {
    if (window.matchMedia('(min-width: 1024px)').matches) content.current?.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) drawer.current?.close();
    }
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  function activateDrawerLink() {
    drawer.current?.close('navigate');
  }

  function renderLinks(mobile = false) {
    return sections.map(({ label, items }) => (
      <section key={label} aria-label={label}>
        <p className="portal-nav-heading" aria-hidden="true">{label}</p>
        {items.map(({ name, path, icon, children: nested }, index) => {
          const submenu = nested ?? [];
          const groupId = `${path}-${label}`;
          const panelId = `${id}-${mobile ? 'mobile' : 'desktop'}-${label}-${index}`;
          const active = pathname === path || submenu.some((child) => child.path === pathname + hash);
          const iconView = <Icon>{icon}</Icon>;
          if (!submenu.length) {
            const link = <NavLink key={path} end to={path + languageQuery} className="portal-nav-item"
              onClick={mobile ? activateDrawerLink : undefined}>
              {iconView}<span className="portal-nav-name">{name}</span>
            </NavLink>;
            return !mobile && collapsed ? <Tooltip key={path}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right">{name}</TooltipContent>
            </Tooltip> : link;
          }
          const links = (close?: () => void) => submenu.map((child) => (
            <Link key={child.path} aria-current={pathname + hash === child.path ? 'page' : undefined}
              to={portalHref(child.path, languageQuery)} className={close ? "portal-popover-option portal-rail-option" : "portal-nav-item"}
              onClick={mobile ? activateDrawerLink : close}>{child.icon}<span>{child.name}</span></Link>
          ));
          if (!mobile && collapsed) return (
            <PortalPopover key={path} label={name} icon={iconView} open={open === groupId} active={active}
              toggle={() => setOpen(open === groupId ? undefined : groupId)} close={() => setOpen((current) => current === groupId ? undefined : current)} side="right">
              {(close) => <><p className="portal-popover-heading">{name}</p>{links(close)}</>}
            </PortalPopover>
          );
          return (
            <div key={path}>
              <button type="button" className="portal-nav-item" data-active={active || undefined} aria-expanded={groups[groupId] ?? active}
                aria-controls={panelId} onClick={() => setGroups({ ...groups, [groupId]: !(groups[groupId] ?? active) })}>
                {iconView}<span className="portal-nav-name">{name}</span>
                <Icon className="portal-nav-chevron"><path d="m6 9 6 6 6-6" /></Icon>
              </button>
              <div className="portal-nav-submenu" id={panelId} hidden={!(groups[groupId] ?? active)}>{links()}</div>
            </div>
          );
        })}
      </section>
    ));
  }

  const notificationCopy = workspaceToolsCopy[locale];
  const avatarView = <AccountAvatar name={identity.name} email={identity.email} src={avatar} locale={locale} />;
  const openMenu = (menu: string) => setOpen(open === menu ? undefined : menu);
  const closeMenu = (menu: string) => setOpen((current) => current === menu ? undefined : current);

  useEffect(() => {
    if (!railMoving) return;
    const timer = window.setTimeout(() => setRailMoving(false), 275);
    return () => window.clearTimeout(timer);
  }, [collapsed, railMoving]);

  function toggleSidebar() {
    setRailMoving(!prefersReducedMotion() && window.matchMedia('(min-width: 768px)').matches);
    const next = !collapsed;
    setCollapsed(next);
    try { window.localStorage.setItem(sidebarPreferenceKey, String(next)); }
    catch { /* The in-memory choice still works without storage. */ }
    setOpen(undefined);
  }

  if (loading) return <AppLoadingScreen locale={locale} />;

  return (
    <>
      <div className="portal-workspace" data-collapsed={collapsed || undefined} data-rail-moving={railMoving || undefined}
        lang={locale} onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && event.propertyName === 'grid-template-columns') setRailMoving(false);
        }}>
        <a className="portal-workspace-skip" href="#portal-workspace-content">{t.skip}</a>
        <aside className="portal-sidebar" id={id + '-sidebar'}>
          <BrandLockup brand={brand} />
          <TooltipProvider>
            <nav className="portal-nav-groups portal-nav-scroll" aria-label={t.navigation}
              onScroll={() => { if (collapsed && open && open !== 'account' && open !== 'notifications') setOpen(undefined); }}>
              {renderLinks()}
            </nav>
          </TooltipProvider>
          {teamSwitcher && <div className="portal-shell-team">{teamSwitcher}</div>}
        </aside>
        <div className="portal-workspace-body">
          <header className="portal-topbar">
            <Button variant="ghost" className="portal-shell-icon portal-shell-desktop-toggle" aria-controls={id + '-sidebar'}
              aria-expanded={!collapsed} aria-label={collapsed ? t.expandSidebar : t.collapseSidebar}
              title={collapsed ? t.expandSidebar : t.collapseSidebar} onClick={toggleSidebar}>
              <Icon><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></Icon>
            </Button>
            <Button variant="ghost" className="portal-shell-icon portal-shell-mobile-toggle" ref={drawerToggle}
              aria-haspopup="dialog" aria-controls={id + '-drawer'} aria-label={t.menu} onClick={() => {
                setOpen(undefined);
                drawer.current?.showModal();
                closeButton.current?.focus();
              }}>
              <Icon><path d="M4 6h16M4 12h16M4 18h16" /></Icon>
            </Button>
            <nav className="portal-breadcrumb" aria-label={t.location}>
              <ol>
                {breadcrumbParents.map(({ label, path }, index) => <li key={path ?? label}>
                  {index > 0 && <span aria-hidden="true">›</span>}
                  {path ? <Link to={portalHref(path, languageQuery)}>{label}</Link> : <span>{label}</span>}
                </li>)}
                <li>
                  {breadcrumbParents.length > 0 && <span aria-hidden="true">›</span>}
                  <span aria-current="page" title={currentTitle}>{currentTitle}</span>
                </li>
              </ol>
            </nav>
            <div className="portal-shell-actions">
              {command?.({
                container: mobileCommandContainer,
                closeDrawer: () => drawer.current?.close('command'),
                restoreFocus: () => drawerToggle.current?.focus({ preventScroll: true }),
              })}
              <div className="portal-shell-utilities">
                {changeTheme && <Button variant="ghost" className="portal-shell-icon portal-shell-theme" data-theme={theme}
                  disabled={preferencesDisabled} aria-label={t.appearance} title={t.appearance}
                  onClick={(event) => { setOpen(undefined); changeTheme(themeOrigin(event.currentTarget, event)); }}>
                  <span className="portal-shell-sun"><Icon><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></Icon></span>
                  <span className="portal-shell-moon"><Icon><path d="M20.9 13.1A9 9 0 0 1 10.9 3.1 9 9 0 1 0 20.9 13.1Z" /></Icon></span>
                </Button>}
                <span id={`${id}-unread`} className="sr-only" role="status">
                  {unreadNotifications !== undefined && notificationsCopy[locale].unread(unreadNotifications)}
                </span>
                <PortalPopover mobileSheet closeLabel={t.closeMenu} label={notificationCopy.notifications}
                  descriptionId={`${id}-unread`}
                  icon={<span className="portal-notification-trigger" aria-hidden="true">
                    <BellIcon size={18} />
                    {!!unreadNotifications && <span ref={notificationBadge} className="portal-notification-badge">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}
                  </span>}
                  open={open === 'notifications'} toggle={() => {
                    if (open !== 'notifications') onNotificationsOpen?.();
                    openMenu('notifications');
                  }} close={() => closeMenu('notifications')}
                  panelClassName="portal-notifications-panel" desktopHeader>
                  {(close) => open === 'notifications' && (notifications ? notifications(close) : <div className="portal-notifications-empty">
                    <span className="portal-notifications-icon"><BellOffIcon size={18} aria-hidden="true" /></span>
                    <div><strong>{notificationCopy.notificationsUnavailable}</strong><p>{notificationCopy.notificationsHint}</p></div>
                  </div>)}
                </PortalPopover>
              </div>
              <div className="portal-shell-account-slot" ref={accountSlot}>
                <PortalPopover mobileSheet panelClassName="account-menu" closeLabel={t.closeMenu} label={t.accountMenu} icon={avatarView}
                  open={open === 'account'} toggle={() => openMenu('account')} close={() => closeMenu('account')}>
                  {(close) => <>
                    <div className="portal-popover-account">
                      {avatarView}
                      <div>
                        <strong title={identity.name}>{identity.name}</strong>
                        <span title={identity.email}>{identity.email}</span>
                      </div>
                    </div>
                    <div className="portal-account-actions">
                      {accountItems.map((item) => (
                        <Link key={item.path} to={portalHref(item.path, languageQuery)} className="portal-popover-option"
                          aria-current={pathname + hash === item.path ? 'location' : undefined} onClick={close}>
                          {item.icon}<span>{item.name}</span>
                        </Link>
                      ))}
                    </div>
                    <div className="portal-account-signout">
                      <button type="button" className="portal-popover-option" disabled={controlsDisabled} onClick={() => {
                        close();
                        setConfirmSignOut(true);
                      }}>
                        <LogOutIcon aria-hidden="true" /><span>{signingOut ? t.signingOut : t.signOut}</span>
                      </button>
                    </div>
                  </>}
                </PortalPopover>
              </div>
            </div>
          </header>
          <Dialog open={confirmSignOut} onOpenChange={setConfirmSignOut}>
            <DialogContent role="alertdialog" className="portal-signout-confirm"
              onPointerDownOutside={(event) => event.preventDefault()}
              onOpenAutoFocus={(event) => { event.preventDefault(); cancelSignOut.current?.focus(); }}
              onCloseAutoFocus={(event) => { event.preventDefault(); accountSlot.current?.querySelector('button')?.focus(); }}>
              <DialogTitle className="ui-dialog-title">{t.signOutTitle}</DialogTitle>
              <DialogDescription className="portal-signout-description">{t.signOutDescription}</DialogDescription>
              <div className="portal-signout-actions">
                <Button variant="secondary" ref={cancelSignOut} onClick={() => setConfirmSignOut(false)}>{t.signOutCancel}</Button>
                <Button disabled={controlsDisabled} onClick={() => { setConfirmSignOut(false); signOut(); }}>{t.signOut}</Button>
              </div>
            </DialogContent>
          </Dialog>
          <dialog className="portal-drawer" id={id + '-drawer'} aria-label={t.menu} ref={drawer}
            onClose={(event) => {
              if (event.currentTarget.returnValue === 'navigate') content.current?.focus();
              else if (event.currentTarget.returnValue !== 'command') drawerToggle.current?.focus();
              event.currentTarget.returnValue = '';
            }}
            onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
            <div className="portal-drawer-panel">
              <div className="portal-drawer-header">
                <BrandLockup brand={brand} short />
                <Button variant="ghost" className="portal-shell-icon" aria-label={t.closeMenu} ref={closeButton} onClick={() => drawer.current?.close()}>
                  <Icon><path d="m6 6 12 12M18 6 6 18" /></Icon>
                </Button>
              </div>
              {command && <div className="portal-drawer-command" ref={setMobileCommandContainer} />}
              <nav className="portal-nav-groups portal-nav-scroll" aria-label={t.navigation}>{renderLinks(true)}</nav>
              {teamSwitcher && <div className="portal-shell-team">{teamSwitcher}</div>}
            </div>
          </dialog>
          <main className="portal-content" id="portal-workspace-content" ref={content} tabIndex={-1}>
            <div className="portal-alert-slot" data-slot="portal-page-alerts">{alerts}</div>
            {children}
          </main>
          <footer className="portal-footer">
            <span className="portal-footer-copyright" title={brand.name}>© {new Date().getFullYear()} {brand.name}</span>
            {footerActions && <div className="portal-footer-actions">{footerActions}</div>}
          </footer>
        </div>
      </div>
    </>
  );
}
