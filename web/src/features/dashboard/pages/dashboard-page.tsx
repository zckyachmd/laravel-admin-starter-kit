import { PasswordPanel, PreferencesPanel, ProfilePanel, SessionsPanel, TotpEnrollmentPanel, TotpRecoveryPanel, type usePreferences } from '../../account';
import type { Identity } from '../../auth';
import type { Locale } from '@/locales';
import { PasskeyPanel } from '../../passkeys';

export type DashboardAction = 'profile' | 'password' | 'revoke' | 'preferences' | 'totp' | 'totp-backup' | 'passkeys';

export function DashboardPage({
  identity, locale, copy: t, notice, preferences, override, clearOverride, action, controlsDisabled,
  runAction, updateIdentity, expireSession, passwordChanged, authenticatorEnabled,
}: {
  identity: Identity;
  locale: Locale;
  copy: { welcome: string; description: string; workspace: string };
  notice?: string;
  preferences: ReturnType<typeof usePreferences>;
  override?: Locale;
  clearOverride: () => void;
  action?: DashboardAction | 'logout';
  controlsDisabled: boolean;
  runAction: (action: DashboardAction, run: () => Promise<void>) => Promise<void>;
  updateIdentity: (identity: Identity) => void;
  expireSession: () => void;
  passwordChanged: () => void;
  authenticatorEnabled?: () => void;
}) {
  return (
    <>
      <h1 className="portal-title">{t.welcome}, {identity.name}</h1>
      <p className="portal-muted">{t.description}</p>
      {notice && <p className="portal-error" role="alert">{notice}</p>}
      <section className="portal-panels" aria-label={t.workspace}>
        <ProfilePanel identity={identity} locale={locale} updateIdentity={updateIdentity} expireSession={expireSession}
          controlsDisabled={controlsDisabled} saving={action === 'profile'} runSave={(save) => runAction('profile', save)} />
        <PreferencesPanel state={preferences} locale={locale} override={override} clearOverride={clearOverride}
          controlsDisabled={controlsDisabled} runSave={(save) => runAction('preferences', save)} />
        <PasswordPanel locale={locale} passwordChanged={passwordChanged} expireSession={expireSession}
          controlsDisabled={controlsDisabled} changing={action === 'password'} runSave={(save) => runAction('password', save)} />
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
    </>
  );
}
