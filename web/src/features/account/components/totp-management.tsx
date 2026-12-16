import { useRef, useState } from 'react';
import { ChevronRight, KeyRound, ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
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
  const activeView = useRef<View | undefined>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);

  function show(next?: View) {
    activeView.current = next;
    setView(next);
  }

  function closeAction() {
    show();
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return <div className="account-method-actions">
    <Dialog open={view === 'options'} onOpenChange={(open) => { if (open || activeView.current === 'options') show(open ? 'options' : undefined); }}>
      <DialogTrigger asChild><Button ref={trigger} variant="secondary" disabled={disabled}>{copy.manage}</Button></DialogTrigger>
      <DialogContent placement="responsive" className="totp-dialog totp-manage-dialog"
        onCloseAutoFocus={(event) => { if (activeView.current) event.preventDefault(); }}>
        <DialogHeader title={copy.manage} closeLabel={copy.close} />
        <DialogDescription className="totp-dialog-description">{copy.manageHelp}</DialogDescription>
        <div className="totp-dialog-body totp-manage-options">
          {canRegenerate && <Button variant="ghost" onClick={() => show('recovery')}>
            <KeyRound size={18} aria-hidden="true" /><span>{copy.rotateTitle}</span><ChevronRight size={15} aria-hidden="true" />
          </Button>}
          <Button variant="ghost" className="account-danger" onClick={() => show('disable')}>
            <ShieldOff size={18} aria-hidden="true" /><span>{copy.disable}</span><ChevronRight size={15} aria-hidden="true" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    {view === 'recovery' && <TotpRecoveryPanel locale={locale} account={account} disabled={disabled} running={recoveryBusy}
      run={runRecovery} expireSession={expireSession} onClose={closeAction} />}
    {view === 'disable' && <TotpDisableDialog locale={locale} disabled={disabled} running={disableBusy}
      run={runDisable} expireSession={expireSession} onDisabled={onDisabled} onClose={closeAction} />}
  </div>;
}
