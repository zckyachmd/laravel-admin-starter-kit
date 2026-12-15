import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import { useLocation, useNavigate } from 'react-router';
import { portalHref } from '@/layouts/portal-navigation';
import type { Locale } from '@/locales';
import { portalToolsCopy } from '@/locales/portal-tools';
import { matchPortalCommands, type PortalCommandSection } from './portal-command-matches';
import './portal-tools.css';

function SearchIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.5 15.5 4.5 4.5"/></svg>;
}

export function PortalCommand({ locale, sections, languageQuery }: {
  locale: Locale;
  sections: PortalCommandSection[];
  languageQuery: string;
}) {
  const t = portalToolsCopy[locale];
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [apple] = useState(() => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform));
  const { matches, suggestions } = matchPortalCommands(sections, query, pathname + hash);
  const usingSuggestions = !matches.length && !!suggestions.length;
  const entries = usingSuggestions ? suggestions : matches;

  function changeOpen(value: boolean) {
    setOpen(value);
    if (!value) setQuery('');
  }

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      const editable = event.target instanceof HTMLElement &&
        (event.target.matches('input, textarea, select') || event.target.isContentEditable);
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.shiftKey ||
          event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || (!open && editable)) return;
      // Do not open a second modal over a confirmation or mobile navigation dialog.
      if (!open && document.querySelector('[role="dialog"][aria-modal="true"], dialog[open], [data-portal-overlay-open]')) return;
      event.preventDefault();
      setOpen((current) => !current);
      setQuery('');
    }
    document.addEventListener('keydown', onShortcut);
    return () => document.removeEventListener('keydown', onShortcut);
  }, [open]);

  function go(path: string) {
    changeOpen(false);
    void navigate(portalHref(path, languageQuery));
  }

  return <Dialog.Root open={open} onOpenChange={changeOpen}>
    <Dialog.Trigger type="button" className="portal-command-trigger" aria-label={t.command} aria-keyshortcuts="Meta+K Control+K">
      <SearchIcon/><span>{t.command}</span><kbd>{apple ? '⌘ K' : 'Ctrl K'}</kbd>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="portal-tools-scrim"/>
      <Dialog.Content className="portal-command-dialog" lang={locale} onOpenAutoFocus={(event) => {
        event.preventDefault();
        input.current?.focus();
      }}>
        <header className="portal-command-header"><Dialog.Title>{t.command}</Dialog.Title>
          <Dialog.Close type="button" className="portal-command-icon" aria-label={t.close}>×</Dialog.Close>
        </header>
        <Dialog.Description className="sr-only">{t.commandHint}</Dialog.Description>
        <Command label={t.command} shouldFilter={false}>
          <div className="portal-command-query"><SearchIcon/>
            <Command.Input ref={input} aria-label={t.query} placeholder={t.placeholder} value={query} onValueChange={setQuery} maxLength={96} autoComplete="off" />
            {!!query && <button type="button" className="portal-command-icon" aria-label={t.clear} onClick={() => {
              setQuery('');
              input.current?.focus();
            }}>×</button>}
          </div>
          {!matches.length && <div className="portal-command-empty" role="status">
            <strong>{query.trim() ? t.noMatches(query.trim()) : t.noPages}</strong>
            {usingSuggestions && <p>{t.emptyHint}</p>}
          </div>}
          <Command.List label={usingSuggestions ? t.suggestions : t.pages} className="portal-command-results">
            {entries.length > 0 && <Command.Group heading={usingSuggestions ? t.suggestions : t.pages}>
              {entries.map((entry) => <Command.Item key={entry.path} value={entry.path} onSelect={() => go(entry.path)}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"><path d="M7 3h8l4 4v14H5V3h2zm7 0v5h5M8 12h8m-8 4h6"/></svg>
                <div><strong>{entry.name}</strong><span className="portal-command-trail">
                  {entry.trail.map((part, index) => <span key={part}>{index > 0 && <i aria-hidden="true">›</i>}{part}</span>)}
                </span></div>
              </Command.Item>)}
            </Command.Group>}
          </Command.List>
        </Command>
        <footer className="portal-command-hints">
          <span><kbd>↑ ↓</kbd> {t.move}</span><span><kbd>Enter</kbd> {t.open}</span><span><kbd>Esc</kbd> {t.close}</span>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
