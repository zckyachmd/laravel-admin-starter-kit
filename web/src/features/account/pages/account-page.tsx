import { PasswordPanel, PreferencesPanel, ProfilePanel, SessionsPanel, TotpEnrollmentPanel, TotpRecoveryPanel, type usePreferences } from '../index';
import type { Identity } from '../../auth';
import type { Locale } from '@/locales';
import { portalToolsCopy } from '@/locales/portal-tools';
import { PasskeyPanel } from '../../passkeys';
import './account-page.css';

export type AccountAction = 'profile' | 'password' | 'revoke' | 'preferences' | 'totp' | 'totp-backup' | 'passkeys';

export function AccountPage({
  identity, locale, copy: t, preferences, override, clearOverride, action, controlsDisabled,
  runAction, updateIdentity, expireSession, passwordChanged, authenticatorEnabled,
}: {
  identity: Identity;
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
  const title = portalToolsCopy[locale].account;
  return (
    <div className="portal-account-page">
      <header><h1 className="portal-title">{title}</h1><p className="portal-muted">{portalToolsCopy[locale].accountDescription}</p></header>
      <section className="portal-panels portal-account-panels" aria-label={t.workspace}>
        <div className="portal-account-anchor" id="account-profile" tabIndex={-1}>
          <ProfilePanel identity={identity} locale={locale} updateIdentity={updateIdentity} expireSession={expireSession}
            controlsDisabled={controlsDisabled} saving={action === 'profile'} runSave={(save) => runAction('profile', save)} />
        </div>
        <div className="portal-account-anchor" id="account-appearance" tabIndex={-1}>
          <PreferencesPanel state={preferences} locale={locale} override={override} clearOverride={clearOverride}
          controlsDisabled={controlsDisabled} runSave={(save) => runAction('preferences', save)} />
        </div>
        <div className="portal-account-anchor" id="account-security" tabIndex={-1}>
          <PasswordPanel locale={locale} passwordChanged={passwordChanged} expireSession={expireSession}
            controlsDisabled={controlsDisabled} changing={action === 'password'} runSave={(save) => runAction('password', save)} />
        </div>
        {identity.totp_enrollment && <TotpEnrollmentPanel status={identity.totp_enrollment} locale={locale}
          controlsDisabled={controlsDisabled} running={action === 'totp'} run={(run) => runAction('totp', run)}
          onEnrolled={authenticatorEnabled ?? expireSession} expireSession={expireSession} />}
        {identity.totp_backup_codes === true && (
          <TotpRecoveryPanel locale={locale} disabled={controlsDisabled} running={action === 'totp-backup'}
            run={(run) => runAction('totp-backup', run)} expireSession={expireSession} />
        )}
        {identity.passkeys_available === true && (
          <PasskeyPanel locale={locale} disabled={controlsDisabled} running={action === 'passkeys'}
            run={(run) => runAction('passkeys', run)} expireSession={expireSession} />
        )}
        <SessionsPanel locale={locale} expireSession={expireSession} controlsDisabled={controlsDisabled}
          revoking={action === 'revoke'} runRevoke={(revoke) => runAction('revoke', revoke)} />
      </section>
    </div>
  );
}
