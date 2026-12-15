import { useSyncExternalStore } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Popover from '@radix-ui/react-popover';
import { Link } from 'react-router';
import type { Locale } from '@/locales';
import { portalToolsCopy } from '@/locales/portal-tools';
import './portal-tools.css';

const smallScreen = '(max-width: 720px)';
function watchWidth(onChange: () => void) {
  const media = window.matchMedia?.(smallScreen);
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
}
function isMobile() {
  return window.matchMedia?.(smallScreen)?.matches ?? false;
}
export function PortalFooterActions({ locale, helpHref }: { locale: Locale; helpHref: string }) {
  const t = portalToolsCopy[locale];
  // Only publish metadata from the build pipeline; do not invent a production version.
  const raw = import.meta.env.VITE_APP_VERSION;
  const version = typeof raw === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,47}$/.test(raw) ? raw : undefined;
  const mobile = useSyncExternalStore(watchWidth, isMobile, () => false);
  return <span className="portal-footer-actions">
    <Link to={helpHref}>{t.help}</Link><span aria-hidden="true">|</span>
    {mobile ? <Dialog.Root>
      <Dialog.Trigger type="button">{t.version}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="portal-tools-scrim"/>
        <Dialog.Content className="portal-version-sheet" lang={locale}>
          <header><Dialog.Title>{t.build}</Dialog.Title><Dialog.Close aria-label={t.close} className="portal-command-icon">×</Dialog.Close></header>
          <Dialog.Description>{version ?? t.noVersion}</Dialog.Description>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root> : <Popover.Root>
      <Popover.Trigger type="button">{t.version}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="portal-version-popover" align="end" side="top" sideOffset={4} collisionPadding={12} aria-label={t.version}>
          <strong>{t.build}</strong>
          <p>{version ?? t.noVersion}</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>}
  </span>;
}
