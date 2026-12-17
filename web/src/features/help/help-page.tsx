import { useState } from 'react';
import { PortalLink } from '@/lib/portal-routing';
import type { Locale } from '@/locales';
import { workspaceToolsCopy } from '@/locales/workspace-tools';
import { Kbd } from '@/components/ui/kbd';
import './help-page.css';

export function HelpPage({ locale, links }: { locale: Locale; links: readonly (string | undefined)[] }) {
  const t = workspaceToolsCopy[locale];
  const [query, setQuery] = useState('');
  const search = query.toLocaleLowerCase(locale).trim();
  // The operator may publish an organizational address; dev does not ship a fake contact.
  const configured = import.meta.env.VITE_SUPPORT_EMAIL;
  const email = typeof configured === 'string' && /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(configured) ? configured : undefined;
  const topics = t.guide.map((guide, index) => ({ ...guide, href: links[index] }))
    .filter(({ href, title, body }) => Boolean(href) && (title + ' ' + body).toLocaleLowerCase(locale).includes(search));
  return <section className="portal-help">
    <header><h1 className="ui-title">{t.help}</h1><p className="ui-muted">{t.helpDescription}</p></header>
    <label className="ui-field"><span>{t.topicsLabel}</span>
      <input type="search" className="ui-input" value={query} placeholder={t.placeholder} maxLength={96} onChange={(event) => setQuery(event.currentTarget.value)}/>
    </label>
    {topics.length ? <div className="portal-help-topics">{topics.map(({ title, body, href }) => <article key={title} className="ui-panel">
      <h2><PortalLink to={href!}>{title}</PortalLink></h2><p>{body}</p>
    </article>)}</div> : <p className="ui-muted" role="status">{search ? t.noMatches(query.trim()) : t.noPages}</p>}
    <section className="ui-panel portal-help-shortcuts" aria-label={t.shortcutsHeading}>
      <h2>{t.shortcutsHeading}</h2>
      <dl>
        <div><dt>{t.command}</dt><dd><Kbd apple="⌘ K">Ctrl+K</Kbd></dd></div>
        <div><dt>{t.kioskShortcut}</dt><dd><Kbd apple="⌥⇧K">Alt+Shift+K</Kbd></dd></div>
      </dl>
    </section>
    <aside className="ui-panel"><h2>{t.contact}</h2><p>{t.contactDescription}</p>{email && <p><a href={`mailto:${email}`}>{email}</a></p>}</aside>
  </section>;
}
