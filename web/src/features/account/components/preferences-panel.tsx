import { accountPreferencesCopy as copy } from '@/locales/account';
import { useId, useRef, useState, type FormEvent } from 'react';
import { authError } from '../../auth';
import { localeNames, parseLocale, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { themeOrigin, type ThemeOrigin } from '@/lib/theme-transition';
import type { Preferences } from '../api/preferences-api';
import type { usePreferences } from '../hooks/use-preferences';

const themes = ['system', 'light', 'dark'] as const;

export function PreferencesPanel({ state, locale, override, clearOverride, controlsDisabled, runSave }: {
  state: ReturnType<typeof usePreferences>;
  locale: Locale;
  override?: Locale;
  clearOverride: () => void;
  controlsDisabled: boolean;
  runSave: (save: () => Promise<void>) => Promise<void>;
}) {
  const t = copy[locale];
  const heading = useId();
  const themeClick = useRef<ThemeOrigin>(undefined);
  const [saving, setSaving] = useState<keyof Preferences>();
  const [feedback, setFeedback] = useState<'saved' | ReturnType<typeof authError<'saveFailed'>>>();
  const { preferences, loadError, retry, save } = state;
  const error = loadError === 'checkFailed' ? t.checkFailed
    : loadError ? authCopy[locale][loadError]
    : feedback === 'invalid' || feedback === 'saveFailed' ? t[feedback]
    : feedback && feedback !== 'saved' ? authCopy[locale][feedback] : undefined;

  function submit(event: FormEvent<HTMLFormElement>, field: keyof Preferences) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const origin = field === 'theme' && submitter ? themeClick.current ?? themeOrigin(submitter) : undefined;
    themeClick.current = undefined;
    if (!preferences || controlsDisabled) return;
    const value = new FormData(event.currentTarget).get(field);
    const next = { ...preferences };
    const language = parseLocale(value);
    if (field === 'locale' && language) next.locale = language;
    else if (field === 'theme' && (value === 'system' || value === 'light' || value === 'dark')) next.theme = value;
    else return;

    void runSave(async () => {
      setSaving(field);
      setFeedback(undefined);
      try {
        if (await save(next, origin)) {
          if (field === 'locale') clearOverride();
          setFeedback('saved');
        }
      } catch (error) {
        setFeedback(authError(error, 'saveFailed'));
      } finally {
        setSaving(undefined);
      }
    });
  }

  return (
    <section className="portal-panel" aria-labelledby={heading}>
      <h2 id={heading}>{t.heading}</h2>
      {preferences && (
        <>
          <form className="portal-form" method="post" aria-busy={saving === 'locale'} onSubmit={(event) => submit(event, 'locale')}>
            <label className="portal-field">
              <span>{t.locale}</span>
              <select key={override ?? preferences.locale} className="portal-input" name="locale"
                defaultValue={override ?? preferences.locale} disabled={controlsDisabled}>
                <option value="en" lang="en">{localeNames.en}</option>
                <option value="id" lang="id">{localeNames.id}</option>
              </select>
            </label>
            <button className="portal-button" type="submit" disabled={controlsDisabled}>{saving === 'locale' ? t.saving : t.saveLocale}</button>
          </form>
          <form className="portal-form" method="post" aria-busy={saving === 'theme'} onSubmit={(event) => submit(event, 'theme')}>
            <label className="portal-field">
              <span>{t.theme}</span>
              <select className="portal-input" name="theme" defaultValue={preferences.theme} disabled={controlsDisabled}>
                {themes.map((theme) => <option key={theme} value={theme}>{t[theme]}</option>)}
              </select>
            </label>
            <button className="portal-button" type="submit" disabled={controlsDisabled}
              onClick={(event) => { themeClick.current = themeOrigin(event.currentTarget, event); }}>{saving === 'theme' ? t.saving : t.saveTheme}</button>
          </form>
        </>
      )}
      {error && <p className="portal-error" role="alert">{error}</p>}
      {loadError && <button className="portal-secondary" type="button" disabled={controlsDisabled} onClick={retry}>{t.retry}</button>}
      <p role="status">{feedback === 'saved' ? t.saved : !preferences && !loadError ? t.loading : ''}</p>
    </section>
  );
}
