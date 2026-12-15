import { useRef, type ReactNode } from 'react';
import { NavLink } from 'react-router';
import type { Locale } from '@/locales';

type NavigationSection = {
  label: string;
  items: { name: string; path: string; icon: ReactNode }[];
};

export function PortalLayout({
  locale, loading, identity, labels: t, sections, languageQuery, sectionTitle, currentTitle,
  controlsDisabled, signingOut, signOut, children,
}: {
  locale: Locale;
  loading: boolean;
  identity: { name: string; email: string };
  labels: { navigation: string; menu: string; skip: string; location: string; signOut: string; signingOut: string };
  sections: NavigationSection[];
  languageQuery: string;
  sectionTitle: string;
  currentTitle: string;
  controlsDisabled: boolean;
  signingOut: boolean;
  signOut: () => void;
  children: ReactNode;
}) {
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const menuToggle = useRef<HTMLElement>(null);
  const content = useRef<HTMLElement>(null);

  function closeMobileMenu() {
    if (!mobileMenu.current?.open) return;
    mobileMenu.current.open = false;
    content.current?.focus();
  }

  function renderLinks(mobile = false) {
    return sections.map(({ label, items }) => (
      <section key={label} aria-label={label}>
        <p className="portal-nav-heading" aria-hidden="true">{label}</p>
        {items.map(({ name, path, icon }) => (
          <NavLink key={path} end to={path + languageQuery} className="portal-nav-item" onClick={mobile ? closeMobileMenu : undefined}>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">{icon}</svg>
            {name}
          </NavLink>
        ))}
      </section>
    ));
  }

  return (
    <>
      {loading && <p className="portal-content" role="status" lang={locale}>
        {locale === 'id' ? 'Memuat preferensi…' : 'Loading preferences…'}
      </p>}
      <div className="portal-workspace" lang={locale} hidden={loading}>
        <a className="portal-workspace-skip" href="#portal-workspace-content">{t.skip}</a>
        <aside className="portal-sidebar">
          <div className="portal-brand"><span aria-hidden="true" className="portal-mark">P</span><span>Laravel Portal</span></div>
          <nav className="portal-nav-groups" aria-label={t.navigation}>{renderLinks()}</nav>
          <div className="portal-sidebar-account"><span className="portal-avatar" aria-hidden="true">{identity.name.slice(0, 1).toUpperCase()}</span><div><strong>{identity.name}</strong><p>{identity.email}</p></div></div>
        </aside>
        <div className="portal-workspace-body">
          <header className="portal-topbar">
            <nav className="portal-breadcrumb" aria-label={t.location}>
              <span>{sectionTitle}</span>
              <span aria-hidden="true"> / </span>
              <span aria-current="page">{currentTitle}</span>
            </nav>
            <button className="portal-secondary" type="button" disabled={controlsDisabled} onClick={signOut}>
              {signingOut ? t.signingOut : t.signOut}
            </button>
          </header>
          <details className="portal-mobile-menu" ref={mobileMenu} onKeyDown={(event) => {
            if (event.key !== 'Escape' || !event.currentTarget.open) return;
            event.preventDefault();
            event.currentTarget.open = false;
            menuToggle.current?.focus();
          }}>
            <summary className="portal-secondary portal-mobile-menu-toggle" ref={menuToggle}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
              {t.menu}
              <svg className="portal-mobile-menu-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </summary>
            <nav className="portal-nav-groups" aria-label={t.navigation}>{renderLinks(true)}</nav>
          </details>
          <main className="portal-content" id="portal-workspace-content" ref={content} tabIndex={-1}>
            {children}
            <footer className="portal-footer">Laravel Portal Starter Kit</footer>
          </main>
        </div>
      </div>
    </>
  );
}
