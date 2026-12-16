import { Globe, Sun, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { accountLayoutCopy, accountPreferencesCopy as copy } from '@/locales/account';
import { useId, useRef, useState, type FormEvent } from 'react';
import { authError } from '@/features/auth/api/auth-api';
import { localeNames, parseLocale, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { themeOrigin, type ThemeOrigin } from '@/lib/theme-transition';
import { resolveDisplayTimeZone } from '@/lib/display-time-zone';
import type { Preferences } from '../api/preferences-api';
import type { usePreferences } from '../hooks/use-preferences';

const themes = ['system', 'light', 'dark'] as const;
const zones = ['UTC', ...(Intl.supportedValuesOf('timeZone'))];

type PanelProps = {
  state: ReturnType<typeof usePreferences>;
  locale: Locale;
  override?: Locale;
  clearOverride: () => void;
  controlsDisabled: boolean;
  runSave: (save: () => Promise<void>) => Promise<void>;
};

export function PreferencesPanel({ state, ...props }: PanelProps) {
  const t = copy[props.locale];
  const layout = accountLayoutCopy[props.locale];
  const heading = useId();
  const { preferences, loadError, retry } = state;
  return <section className="ui-panel account-preferences" aria-labelledby={heading}>
    <header className="account-card-header">
      <p className="account-eyebrow">{layout.preferencesLabel}</p>
      <h2 id={heading}>{layout.preferencesTitle}</h2><p>{layout.preferenceDescription}</p>
    </header>
    {preferences && <PreferencesForm key={JSON.stringify([preferences, props.override])} {...props} state={state} preferences={preferences} />}
    {!preferences && !loadError && <div role="status"><span className="sr-only">{t.loading}</span>
      {[1, 2, 3].map((row) => <div key={row} className="account-row"><Skeleton className="h-8 w-8" /><Skeleton className="h-5 w-32" /><Skeleton className="ml-auto h-9 w-20" /></div>)}</div>}
    {loadError && <Alert variant="destructive"><AlertDescription>{loadError === 'checkFailed' ? t.checkFailed : authCopy[props.locale][loadError]}
      <Button variant="secondary" disabled={props.controlsDisabled} onClick={retry}>{t.retry}</Button>
    </AlertDescription></Alert>}
  </section>;
}

function PreferencesForm({ preferences, state, locale, override, clearOverride, controlsDisabled, runSave }: PanelProps & { preferences: Preferences }) {
  const t = copy[locale];
  const layout = accountLayoutCopy[locale];
  const [language, setLanguage] = useState(override ?? preferences.locale);
  const [theme, setTheme] = useState(preferences.theme);
  const [zone, setZone] = useState(preferences.timezone ?? '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'invalidZone' | ReturnType<typeof authError<'saveFailed'>>>();
  const origin = useRef<ThemeOrigin>(undefined);
  const zoneId = useId();
  const themeId = useId();
  const errorId = useId();
  const validZone = resolveDisplayTimeZone(zone.trim());
  const preview = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: validZone });
  const error = feedback === 'invalidZone' ? layout.invalidZone : feedback === 'saveFailed' || feedback === 'invalid' ? t[feedback]
    : feedback && feedback !== 'saved' ? authCopy[locale][feedback] : undefined;
  const changed = language !== preferences.locale || theme !== preferences.theme || zone.trim() !== (preferences.timezone ?? '') || !!override;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled || !changed) return;
    if (zone.trim() && (!validZone || /^[+-]/.test(zone.trim()))) { setFeedback('invalidZone'); return; }
    const clickOrigin = origin.current;
    origin.current = undefined;
    void runSave(async () => {
      setSaving(true);
      setFeedback(undefined);
      try {
        if (await state.save({ locale: language, theme, timezone: zone.trim() || null }, clickOrigin)) {
          clearOverride();
        }
      } catch (error) {
        setFeedback(authError(error, 'saveFailed'));
      } finally {
        setSaving(false);
      }
    });
  }

  return <form method="post" onSubmit={submit} aria-busy={saving}>
    <label className="account-row"><span className="account-row-icon"><Globe aria-hidden="true" /></span>
      <span className="account-row-copy"><strong>{t.locale}</strong><small>{layout.localeDescription}</small></span>
      <select className="ui-input" name="locale" value={language} disabled={controlsDisabled}
        onChange={(event) => { const next = parseLocale(event.target.value); if (next) setLanguage(next); }}>
        <option value="en" lang="en">{localeNames.en}</option><option value="id" lang="id">{localeNames.id}</option>
      </select>
    </label>
    <div className="account-row"><span className="account-row-icon"><Sun aria-hidden="true" /></span>
      <span className="account-row-copy"><strong id={themeId}>{t.theme}</strong><small>{layout.themeDescription}</small></span>
      <fieldset aria-labelledby={themeId} disabled={controlsDisabled}>
        {themes.map((choice) => <label key={choice}><input className="sr-only" type="radio" name="theme" value={choice}
          checked={theme === choice} onChange={() => setTheme(choice)} /><span>{t[choice]}</span></label>)}
      </fieldset>
    </div>
    <label className="account-row" htmlFor={zoneId}><span className="account-row-icon"><Timer aria-hidden="true" /></span>
      <span className="account-row-copy"><strong>{layout.timezone}</strong><small>{layout.timezoneDescription}</small></span>
      <input id={zoneId} className="ui-input" list={`${zoneId}-values`} name="timezone" placeholder={layout.deviceZone}
        type="text" autoComplete="off" spellCheck={false} value={zone} disabled={controlsDisabled}
        aria-invalid={feedback === 'invalidZone' || undefined} aria-describedby={feedback === 'invalidZone' ? errorId : undefined}
        onChange={(event) => { setFeedback(undefined); setZone(event.target.value); }} />
      <datalist id={`${zoneId}-values`}>{zones.map((timeZone) => <option key={timeZone} value={timeZone} />)}</datalist>
    </label>
    <div className="account-preference-preview"><span className="account-eyebrow">{layout.timePreview}</span>
      <strong>{preview.format(new Date())}</strong><span className="ui-muted text-xs">{validZone ?? layout.deviceZone}</span></div>
    {error && <Alert variant="destructive" id={errorId}><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="account-dialog-footer"><p className="mr-auto self-center text-sm ui-muted" role="status">
      {changed ? layout.unsaved : t.saved}</p>
      <Button type="submit" disabled={controlsDisabled || !changed}
        onClick={(event) => { origin.current = themeOrigin(event.currentTarget, event); }}>{saving ? t.saving : layout.savePreferences}</Button></div>
  </form>;
}
