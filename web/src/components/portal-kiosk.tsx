import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MaximizeIcon, MinimizeIcon } from 'lucide-react';
import type { Locale } from '@/locales';
import { kioskCopy } from '@/locales/kiosk';
import { Button } from './ui/button';
import { Kbd } from './ui/kbd';
import './portal-kiosk.css';

type Mode = 'fullscreen' | 'focus';

function overlayOpen() {
  return document.querySelector(
    'dialog[open], [role="dialog"][aria-modal="true"], [data-portal-overlay-open], .portal-popover-content:not([hidden])',
  );
}

export function usePortalKiosk(locale: Locale, disabled: boolean) {
  const [mode, setMode] = useState<Mode>();
  const entryButton = useRef<HTMLButtonElement>(null);
  const exitButton = useRef<HTMLButtonElement>(null);
  const fullscreenMarker = useRef<HTMLSpanElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const ownsFullscreen = useRef(false);
  const pending = useRef(false);
  const mounted = useRef(false);
  const copy = kioskCopy[locale];
  const browserSupportsFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled &&
    typeof document.documentElement.requestFullscreen === 'function';

  async function toggle() {
    if (pending.current || (!mode && disabled) || overlayOpen()) return;
    if (mode === 'focus') {
      setMode(undefined);
      return;
    }
    if (!mode && document.fullscreenElement) return;
    pending.current = true;
    try {
      if (mode === 'fullscreen') {
        if (ownsFullscreen.current && document.fullscreenElement === document.documentElement) {
          await document.exitFullscreen();
        } else {
          setMode(undefined);
        }
        return;
      }
      restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (browserSupportsFullscreen) {
        ownsFullscreen.current = true;
        try {
          await document.documentElement.requestFullscreen();
          if (mounted.current && document.fullscreenElement === document.documentElement) {
            setMode('fullscreen');
          } else if (!mounted.current && document.fullscreenElement === document.documentElement) {
            await document.exitFullscreen();
          }
          return;
        } catch {
          ownsFullscreen.current = false;
          // Browser policy may deny fullscreen. The exit control explicitly labels focus mode.
        }
      }
      if (mounted.current) setMode('focus');
    } catch {
      // If a browser rejects exiting, its native Escape remains available.
    } finally {
      pending.current = false;
    }
  }

  useEffect(() => {
    mounted.current = true;
    function onFullscreenChange() {
      if (ownsFullscreen.current && document.fullscreenElement !== document.documentElement) {
        ownsFullscreen.current = false;
        setMode(undefined);
      }
    }
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      mounted.current = false;
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      if (ownsFullscreen.current && document.fullscreenElement === document.documentElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 ||
          (event.target instanceof HTMLElement && (
            event.target.isContentEditable || event.target.closest('input, textarea, select, [role="textbox"], [role="combobox"]')
          )) || overlayOpen()) return;
      const toggleKeys = event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey &&
        (event.code === 'KeyK' || event.key.toLowerCase() === 'k');
      const escape = mode === 'focus' && event.key === 'Escape' && !event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey;
      if (!(toggleKeys || escape) || (!mode && disabled)) return;
      event.preventDefault();
      void toggle();
    }
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  });

  useLayoutEffect(() => {
    if (mode === 'fullscreen') {
      fullscreenMarker.current?.closest('main')?.focus({ preventScroll: true });
    } else if (mode === 'focus') {
      exitButton.current?.focus({ preventScroll: true });
    } else if (restoreFocus.current) {
      const previous = restoreFocus.current;
      restoreFocus.current = null;
      if (previous !== document.body && previous.isConnected && previous.getClientRects().length) {
        previous.focus({ preventScroll: true });
      } else {
        entryButton.current?.focus({ preventScroll: true });
      }
    }
  }, [mode]);

  const shortcut = <Kbd className="portal-kiosk-kbd" apple="⌥⇧K">Alt+Shift+K</Kbd>;
  const label = browserSupportsFullscreen ? copy.enter : copy.fallbackEnter;
  const entry = <Button ref={entryButton} variant="ghost" className="portal-kiosk-trigger" aria-keyshortcuts="Alt+Shift+K"
    disabled={disabled} onClick={() => void toggle()}><MaximizeIcon aria-hidden="true" /><span>{label}</span>{shortcut}</Button>;

  const exit = mode === 'fullscreen' ? <span hidden ref={fullscreenMarker} data-portal-kiosk="fullscreen" />
    : mode === 'focus' ? <div data-portal-kiosk="focus" className="portal-kiosk-tools">
    <Button ref={exitButton} variant="secondary" className="portal-kiosk-trigger" aria-keyshortcuts="Alt+Shift+K Escape"
      onClick={() => void toggle()}><MinimizeIcon aria-hidden="true" />
      <span>{copy.fallbackExit}</span>{shortcut}
    </Button>
  </div> : null;

  return { entry, exit };
}
