import { PasswordPanel, PreferencesPanel, ProfilePanel, SessionsPanel, TotpEnrollmentPanel, TotpRecoveryPanel, type usePreferences } from '../../account';
import type { Identity } from '../../auth';
import type { Locale } from '@/locales';
import { PasskeyPanel } from '../../passkeys';
import { DashboardHero } from '../components/dashboard-hero';
import { DashboardHeading, DashboardOverview, type DashboardLinks } from '../components/dashboard-overview';
import '../dashboard.css';

export type DashboardAction = 'profile' | 'password' | 'revoke' | 'preferences' | 'totp' | 'totp-backup' | 'passkeys';

export function DashboardPage({
  identity, locale, copy: t, preferences, override, clearOverride, action, controlsDisabled,
  runAction, updateIdentity, expireSession, passwordChanged, authenticatorEnabled, timeZone, links,
}: {
  identity: Identity;
  locale: Locale;
  copy: { workspace: string };
  timeZone?: string;
  links?: DashboardLinks;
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
    <div className="dashboard-page">
      <DashboardHeading locale={locale} />
      <DashboardHero name={identity.name} locale={locale} timeZone={timeZone} />
      <DashboardOverview locale={locale} links={links} />
      <section className="portal-panels dashboard-account-panels" aria-label={t.workspace}>
        <div className="dashboard-account-anchor" id="dashboard-profile" tabIndex={-1}>
          <ProfilePanel identity={identity} locale={locale} updateIdentity={updateIdentity} expireSession={expireSession}
            controlsDisabled={controlsDisabled} saving={action === 'profile'} runSave={(save) => runAction('profile', save)} />
        </div>
        <PreferencesPanel state={preferences} locale={locale} override={override} clearOverride={clearOverride}
          controlsDisabled={controlsDisabled} runSave={(save) => runAction('preferences', save)} />
        <div className="dashboard-account-anchor" id="dashboard-security" tabIndex={-1}>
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
