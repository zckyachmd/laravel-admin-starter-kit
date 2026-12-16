import { useRef, useState } from 'react';
import { ChevronDown, KeyRound, ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PortalPopover } from '@/layouts/responsive-popover';
import type { Locale } from '@/locales';
import type { BackupCodeAccount } from './totp-backup-file';
import { totpCopy } from './totp-copy';
import { TotpDisableDialog } from './totp-disable-dialog';
import { TotpRecoveryPanel } from './totp-recovery-panel';

type View = 'options' | 'recovery' | 'disable';

export function TotpManagement({ account, locale, disabled, canRegenerate, recoveryBusy, disableBusy, runRecovery, runDisable,
  onDisabled, expireSession }: {
  account: BackupCodeAccount; locale: Locale; disabled: boolean; canRegenerate: boolean;
  recoveryBusy: boolean; disableBusy: boolean;
  runRecovery: (action: () => Promise<void>) => Promise<void>;
  runDisable: (action: () => Promise<void>) => Promise<void>;
  onDisabled: () => void; expireSession: () => void;
}) {
  const copy = totpCopy[locale];
  const [view, setView] = useState<View>();
  const trigger = useRef<HTMLButtonElement>(null);

  function closeAction() {
    setView(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return <div className="account-method-actions">
    <PortalPopover label={copy.manage} icon={<><span>{copy.manage}</span><ChevronDown size={14} aria-hidden="true" /></>}
      open={view === 'options'} toggle={() => setView((active) => active === 'options' ? undefined : 'options')}
      close={() => setView((active) => active === 'options' ? undefined : active)}
      triggerRef={trigger} triggerVariant="secondary" triggerClassName="account-method-menu-trigger"
      panelClassName="account-method-menu" disabled={disabled}>
      {() => view === 'options' && <>
        {canRegenerate && <Button variant="ghost" onClick={() => setView('recovery')}>
          <KeyRound size={16} aria-hidden="true" /><span>{copy.rotateTitle}</span>
        </Button>}
        <Button variant="ghost" className="account-danger" onClick={() => setView('disable')}>
          <ShieldOff size={16} aria-hidden="true" /><span>{copy.disable}</span>
        </Button>
      </>}
    </PortalPopover>
    {view === 'recovery' && <TotpRecoveryPanel locale={locale} account={account} disabled={disabled} running={recoveryBusy}
      run={runRecovery} expireSession={expireSession} onClose={closeAction} />}
    {view === 'disable' && <TotpDisableDialog locale={locale} disabled={disabled} running={disableBusy}
      run={runDisable} expireSession={expireSession} onDisabled={onDisabled} onClose={closeAction} />}
  </div>;
}
