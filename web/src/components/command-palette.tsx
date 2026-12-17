import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { createPortal } from 'react-dom';
import { XIcon } from 'lucide-react';
import { Command } from 'cmdk';
import { usePortalLocation, usePortalNavigate } from '@/lib/portal-routing';
import { portalHref } from '@/layouts/portal-navigation';
import { usePortalMobile } from '@/layouts/use-portal-mobile';
import type { Locale } from '@/locales';
import { workspaceToolsCopy } from '@/locales/workspace-tools';
import { Kbd } from '@/components/ui/kbd';
import { matchCommands, type CommandSection } from './command-matches';
import './command-palette.css';

function SearchIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.5 15.5 4.5 4.5"/></svg>;
}

function lockCommandBackground() {
  const html = document.documentElement;
  const { scrollX, scrollY } = window;
  html.style.setProperty('--command-background-top', `${-scrollY}px`);
  html.setAttribute('data-command-scroll-lock', '');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) html.setAttribute('data-command-touch-pan', '');

  let pan: { list: HTMLElement | null; x: number; y: number; lastY: number; dragging: boolean } | undefined;
  function startTouch(event: TouchEvent) {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    if (!touch) {
      pan = undefined;
      return;
    }
    const target = event.target instanceof Element ? event.target
      : event.target instanceof Node ? event.target.parentElement : null;
    pan = { list: target?.closest('.portal-command-dialog .portal-command-results') ?? null,
      x: touch.clientX, y: touch.clientY, lastY: touch.clientY, dragging: false };
  }

  function guardTouch(event: TouchEvent) {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    if (!touch) pan = undefined;
    if (!touch || !pan || !event.cancelable) return;
    const delta = pan.lastY - touch.clientY;
    pan.lastY = touch.clientY;
    const list = pan.list;
    if (ios) {
      if (!pan.dragging) {
        const distanceY = Math.abs(pan.y - touch.clientY);
        if (distanceY < 5 || distanceY < Math.abs(pan.x - touch.clientX)) return;
        pan.dragging = true;
      }
      // On iOS, keep one-finger drags local while leaving taps and pinch zoom native.
      event.preventDefault();
      if (list) list.scrollTop += delta;
    } else if (delta && (!list || list.scrollHeight <= list.clientHeight
      || (delta < 0 && list.scrollTop <= 0)
      || (delta > 0 && list.scrollHeight - list.clientHeight - list.scrollTop <= 1))) {
      event.preventDefault();
    }
  }

  document.addEventListener('touchstart', startTouch, { capture: true, passive: true });
  document.addEventListener('touchmove', guardTouch, { capture: true, passive: false });
  return () => {
    document.removeEventListener('touchstart', startTouch, true);
    document.removeEventListener('touchmove', guardTouch, true);
    html.removeAttribute('data-command-touch-pan');
    html.removeAttribute('data-command-scroll-lock');
    html.style.removeProperty('--command-background-top');
    window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  };
}

export function CommandPalette({ locale, sections, languageQuery, mobile }: {
  locale: Locale;
  sections: CommandSection[];
  languageQuery: string;
  mobile: { container: HTMLDivElement | null; closeDrawer: () => void; restoreFocus: () => void };
}) {
  const t = workspaceToolsCopy[locale];
  const navigate = usePortalNavigate();
  const { pathname, hash } = usePortalLocation();
  const [open, setOpen] = useState(false);
  const phone = usePortalMobile();
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const routeOwnsFocus = useRef(false);
  const { matches, suggestions } = matchCommands(sections, query, pathname + hash);
  const usingSuggestions = !matches.length && !!suggestions.length;
  const entries = usingSuggestions ? suggestions : matches;

  useLayoutEffect(() => {
    if (open && phone) return lockCommandBackground();
  }, [open, phone]);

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
      if (!open && document.querySelector('[role="dialog"][aria-modal="true"], dialog[open], [data-overlay-open]')) return;
      event.preventDefault();
      setOpen((current) => !current);
      setQuery('');
    }
    document.addEventListener('keydown', onShortcut);
    return () => document.removeEventListener('keydown', onShortcut);
  }, [open]);

  function go(path: string) {
    routeOwnsFocus.current = path.includes('#') && path !== pathname + hash;
    changeOpen(false);
    void navigate(portalHref(path, languageQuery));
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger type="button" className="portal-command-trigger" aria-label={t.command} aria-keyshortcuts="Meta+K Control+K">
      <SearchIcon/><span>{t.command}</span><Kbd apple="⌘ K">Ctrl K</Kbd>
    </DialogTrigger>
    {mobile.container && createPortal(
      <button type="button" className="portal-command-trigger portal-command-trigger-drawer"
        aria-haspopup="dialog" onClick={() => { mobile.closeDrawer(); changeOpen(true); }}>
        <SearchIcon/><span>{t.command}</span>
      </button>, mobile.container,
    )}
    <DialogContent className="portal-command-dialog" placement="responsive" lang={locale} onCloseAutoFocus={(event) => {
      if (routeOwnsFocus.current) {
        routeOwnsFocus.current = false;
        event.preventDefault();
        return;
      }
      if (phone) {
        event.preventDefault();
        mobile.restoreFocus();
      }
    }} onOpenAutoFocus={(event) => {
      event.preventDefault();
      input.current?.focus({ preventScroll: true });
    }}>
      <DialogHeader title={t.command} closeLabel={t.close} />
      <DialogDescription className="sr-only">{t.commandHint}</DialogDescription>
      <Command label={t.command} shouldFilter={false}>
        <div className="portal-command-query"><SearchIcon/>
          <Command.Input ref={input} aria-label={t.query} placeholder={t.placeholder} value={query} onValueChange={setQuery} maxLength={96} autoComplete="off" />
          {!!query && <button type="button" className="ui-dialog-icon" aria-label={t.clear} onClick={() => {
            setQuery('');
            input.current?.focus({ preventScroll: true });
          }}><XIcon aria-hidden="true" /></button>}
        </div>
        {!matches.length && <div className="portal-command-empty" role="status">
          <strong>{query.trim() ? t.noMatches(query.trim()) : t.noPages}</strong>
          {usingSuggestions && <p>{t.emptyHint}</p>}
        </div>}
        <Command.List label={usingSuggestions ? t.suggestions : t.pages} className="portal-command-results">
          {entries.length > 0 && <Command.Group heading={usingSuggestions ? t.suggestions : t.pages}>
            {entries.map((entry) => <Command.Item key={entry.path} value={entry.path} onSelect={() => go(entry.path)}>
              <span className="portal-command-result-icon" aria-hidden="true">{entry.icon}</span>
              <div><strong>{entry.name}</strong><span className="portal-command-trail">
                {entry.trail.map((part, index) => <span key={part}>{index > 0 && <i aria-hidden="true">›</i>}{part}</span>)}
              </span></div>
            </Command.Item>)}
          </Command.Group>}
        </Command.List>
      </Command>
      <footer className="portal-command-hints">
        <span className="portal-command-hint-group">
          <span><Kbd>↑ ↓</Kbd>{t.move}</span>
          <span><Kbd>Enter</Kbd>{t.open}</span>
        </span>
        <span><Kbd>Esc</Kbd>{t.close}</span>
      </footer>
    </DialogContent>
  </Dialog>;
}
