import { FactorRecoveryPanel } from '../components/factor-recovery-panel';
import { AccountEmailPanel, PasswordPanel, PreferencesPanel, ProfilePanel, SessionsPanel, TotpEnrollmentPanel, type usePreferences } from '../index';
import { ArrowRight, CircleCheckIcon, Laptop, ShieldCheckIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { PortalLink, usePortalLocation } from '@/lib/portal-routing';
import { accountSectionFromHash, accountSectionHash, accountSectionId, accountSections } from '../account-sections';
import { accountLayoutCopy } from '@/locales/account';
import { accountEmailCopy } from '@/locales/account-email';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { readSession, type Identity, type IdentityPatch } from '../../auth/api/auth-api';
import type { Locale } from '@/locales';
import { workspaceToolsCopy } from '@/locales/workspace-tools';
import { PasskeyPanel } from '../../passkeys';
import { TotpManagement } from '../components/totp-management';
import { AccountCardHeading } from '../components/account-card-heading';
import './account-page.css';

export type AccountAction = 'profile' | 'password' | 'revoke' | 'preferences' | 'totp' | 'totp-backup' | 'totp-disable' | 'passkeys';

export function AccountPage({
  identity, locale, copy: t, preferences, override, clearOverride, action, controlsDisabled,
  runAction, updateIdentity, expireSession, passwordChanged, authenticatorEnabled, avatar, avatarChanged,
}: {
  identity: Identity;
  avatar?: string;
  avatarChanged: (hasAvatar: boolean) => void;
  locale: Locale;
  copy: { workspace: string };
  preferences: ReturnType<typeof usePreferences>;
  override?: Locale;
  clearOverride: () => void;
  action?: AccountAction | 'logout';
  controlsDisabled: boolean;
  runAction: (action: AccountAction, run: () => Promise<void>) => Promise<void>;
  updateIdentity: (patch: IdentityPatch) => void;
  expireSession: () => void;
  passwordChanged: () => void;
  authenticatorEnabled?: () => void;
}) {
  const location = usePortalLocation();
  const securityHeading = useRef<HTMLHeadingElement>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string>();
  const [confirmedAccountId, setConfirmedAccountId] = useState<number>();
  const section = accountSectionFromHash(location.hash) ?? 'profile';
  const labels = accountLayoutCopy[locale];
  const title = workspaceToolsCopy[locale].account;
  const backupAccount = { name: identity.name, email: identity.email };

  function refreshAccountIdentity() {
    void readSession().then((current) => {
      if (current?.id === identity.id) updateIdentity({ email: current.email });
    }).catch(() => { /* The email panel independently revalidates its confirmed address. */ });
  }
  function handleEmailVerified() {
    setConfirmedAccountId(identity.id);
    refreshAccountIdentity();
  }

  function authenticatorDisabled() {
    updateIdentity({ totp_enrollment: 'available', totp_backup_codes: false });
    refreshAccountIdentity();
    requestAnimationFrame(() => securityHeading.current?.focus());
  }

  return (
    <div className="portal-account-page">
      <header><h1 className="ui-title">{title}</h1><p className="ui-muted">{workspaceToolsCopy[locale].accountDescription}</p></header>
      {section === 'profile' && confirmedAccountId === identity.id && (
        <Alert variant="success" role="status" aria-atomic="true" autoDismiss>
          <CircleCheckIcon size={19} aria-hidden="true" />
          <AlertTitle>{accountEmailCopy[locale].done}</AlertTitle>
          <AlertDescription>{accountEmailCopy[locale].doneDescription}</AlertDescription>
        </Alert>
      )}
      <nav className="account-tabs" aria-label={labels.label}>
        {accountSections.map((key) => <PortalLink key={key} to={{ pathname: location.pathname, search: location.search, hash: accountSectionHash(key) }} aria-current={section === key ? 'page' : undefined}>{labels[key]}</PortalLink>)}
      </nav>
      <section className="portal-account-panels" aria-label={t.workspace}>
        {section === 'profile' && <div className="portal-account-anchor" id={accountSectionId('profile')} tabIndex={-1}>
          <ProfilePanel avatar={avatar} avatarChanged={avatarChanged} identity={identity} locale={locale} updateIdentity={updateIdentity} expireSession={expireSession}
            controlsDisabled={controlsDisabled} saving={action === 'profile'} emailVerified={verifiedEmail === identity.email} runSave={(save) => runAction('profile', save)}
            email={<AccountEmailPanel key={identity.id} accountId={identity.id} sessionEmail={identity.email} locale={locale} onVerified={handleEmailVerified} onStatus={setVerifiedEmail} />} />
        </div>}
        {section === 'appearance' && <div className="portal-account-anchor" id={accountSectionId('appearance')} tabIndex={-1}>
          <PreferencesPanel state={preferences} locale={locale} override={override} clearOverride={clearOverride}
          controlsDisabled={controlsDisabled} runSave={(save) => runAction('preferences', save)} />
        </div>}
        {section === 'security' && <div className="portal-account-anchor account-security" id={accountSectionId('security')} tabIndex={-1}>
          <div className="ui-panel account-signin-methods">
            <AccountCardHeading icon={ShieldCheckIcon} titleRef={securityHeading} title={labels.securityTitle} description={labels.securityDescription} />
            <PasswordPanel locale={locale} passwordChanged={passwordChanged} expireSession={expireSession}
              controlsDisabled={controlsDisabled} changing={action === 'password'} runSave={(save) => runAction('password', save)} />
            {identity.totp_enrollment && <TotpEnrollmentPanel status={identity.totp_enrollment} locale={locale} account={backupAccount}
              controlsDisabled={controlsDisabled} running={action === 'totp'} run={(run) => runAction('totp', run)}
              onEnrolled={authenticatorEnabled ?? expireSession} expireSession={expireSession}
              enrolledActions={<TotpManagement account={backupAccount} locale={locale} disabled={controlsDisabled}
                canRegenerate={identity.totp_backup_codes === true} recoveryBusy={action === 'totp-backup'} disableBusy={action === 'totp-disable'}
                runRecovery={(run) => runAction('totp-backup', run)} runDisable={(run) => runAction('totp-disable', run)}
                onDisabled={authenticatorDisabled} expireSession={expireSession} />} />}
            {identity.passkeys_available === true && (
              <PasskeyPanel locale={locale} disabled={controlsDisabled} running={action === 'passkeys'}
                run={(run) => runAction('passkeys', run)} expireSession={expireSession} />
            )}
          </div>
          <FactorRecoveryPanel key={identity.id} accountId={identity.id} locale={locale} disabled={controlsDisabled} expireSession={expireSession} />
          <PortalLink className="account-session-link"
            to={{ pathname: location.pathname, search: location.search, hash: accountSectionHash('sessions') }}>
            <Laptop size={18} aria-hidden="true" />
            <span>{labels.reviewSessions}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </PortalLink>
        </div>}
        {section === 'sessions' && <div className="portal-account-anchor" id={accountSectionId('sessions')} tabIndex={-1}><SessionsPanel locale={locale} expireSession={expireSession} controlsDisabled={controlsDisabled}
          revoking={action === 'revoke'} runRevoke={(revoke) => runAction('revoke', revoke)} /></div>}
      </section>
    </div>
  );
}
