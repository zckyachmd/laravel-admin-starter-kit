import { AccountEmailPanel, PasswordPanel, PreferencesPanel, ProfilePanel, SessionsPanel, TotpEnrollmentPanel, TotpRecoveryPanel, type usePreferences } from '../index';
import { ArrowRight, Laptop, ShieldCheckIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { accountLayoutCopy } from '@/locales/account';
import { readSession, type Identity } from '../../auth/api/auth-api';
import type { Locale } from '@/locales';
import { portalToolsCopy } from '@/locales/portal-tools';
import { PasskeyPanel } from '../../passkeys';
import { AccountCardHeading } from '../components/account-card-heading';
import './account-page.css';

export type AccountAction = 'profile' | 'password' | 'revoke' | 'preferences' | 'totp' | 'totp-backup' | 'passkeys';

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
  updateIdentity: (identity: Identity) => void;
  expireSession: () => void;
  passwordChanged: () => void;
  authenticatorEnabled?: () => void;
}) {
  const location = useLocation();
  const [verifiedEmail, setVerifiedEmail] = useState<string>();
  const sections = ['profile', 'appearance', 'security', 'sessions'] as const;
  const section = sections.find((key) => location.hash === `#account-${key}`) ?? 'profile';
  const labels = accountLayoutCopy[locale];
  const title = portalToolsCopy[locale].account;
  const backupAccount = { name: identity.name, email: identity.email };

  function refreshEmailIdentity() {
    void readSession().then((current) => {
      if (current?.id === identity.id) updateIdentity(current);
    }).catch(() => { /* The email panel independently revalidates its confirmed address. */ });
  }
  return (
    <div className="portal-account-page">
      <header><h1 className="ui-title">{title}</h1><p className="ui-muted">{portalToolsCopy[locale].accountDescription}</p></header>
      <nav className="account-tabs" aria-label={labels.label}>
        {sections.map((key) => <Link key={key} to={{ pathname: location.pathname, search: location.search, hash: `#account-${key}` }}
          preventScrollReset aria-current={section === key ? 'page' : undefined}>{labels[key]}</Link>)}
      </nav>
      <section className="portal-account-panels" aria-label={t.workspace}>
        {section === 'profile' && <div className="portal-account-anchor" id="account-profile" tabIndex={-1}>
          <ProfilePanel avatar={avatar} avatarChanged={avatarChanged} identity={identity} locale={locale} updateIdentity={updateIdentity} expireSession={expireSession}
            controlsDisabled={controlsDisabled} saving={action === 'profile'} emailVerified={verifiedEmail === identity.email} runSave={(save) => runAction('profile', save)}
            email={<AccountEmailPanel key={identity.id} accountId={identity.id} locale={locale} onVerified={refreshEmailIdentity} onStatus={setVerifiedEmail} />} />
        </div>}
        {section === 'appearance' && <div className="portal-account-anchor" id="account-appearance" tabIndex={-1}>
          <PreferencesPanel state={preferences} locale={locale} override={override} clearOverride={clearOverride}
          controlsDisabled={controlsDisabled} runSave={(save) => runAction('preferences', save)} />
        </div>}
        {section === 'security' && <div className="portal-account-anchor account-security" id="account-security" tabIndex={-1}>
          <div className="ui-panel account-signin-methods">
            <AccountCardHeading icon={ShieldCheckIcon} title={labels.securityTitle} description={labels.securityDescription} />
            <PasswordPanel locale={locale} passwordChanged={passwordChanged} expireSession={expireSession}
              controlsDisabled={controlsDisabled} changing={action === 'password'} runSave={(save) => runAction('password', save)} />
            {identity.totp_enrollment && <TotpEnrollmentPanel status={identity.totp_enrollment} locale={locale} account={backupAccount}
              controlsDisabled={controlsDisabled} running={action === 'totp'} run={(run) => runAction('totp', run)}
              onEnrolled={authenticatorEnabled ?? expireSession} expireSession={expireSession}
              recoveryAction={identity.totp_backup_codes === true && <TotpRecoveryPanel locale={locale}
                account={backupAccount} disabled={controlsDisabled} running={action === 'totp-backup'}
                run={(run) => runAction('totp-backup', run)} expireSession={expireSession} />} />}
            {identity.passkeys_available === true && (
              <PasskeyPanel locale={locale} disabled={controlsDisabled} running={action === 'passkeys'}
                run={(run) => runAction('passkeys', run)} expireSession={expireSession} />
            )}
          </div>
          <Link className="account-session-link" preventScrollReset
            to={{ pathname: location.pathname, search: location.search, hash: '#account-sessions' }}>
            <Laptop size={18} aria-hidden="true" />
            <span>{labels.reviewSessions}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>}
        {section === 'sessions' && <div className="portal-account-anchor" id="account-sessions" tabIndex={-1}><SessionsPanel locale={locale} expireSession={expireSession} controlsDisabled={controlsDisabled}
          revoking={action === 'revoke'} runRevoke={(revoke) => runAction('revoke', revoke)} /></div>}
      </section>
    </div>
  );
}
