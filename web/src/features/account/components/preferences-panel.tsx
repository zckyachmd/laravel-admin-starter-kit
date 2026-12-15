import { useId, useState, type FormEvent } from 'react';
import { authError } from '../../auth';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import type { Preferences } from '../api/preferences-api';
import type { usePreferences } from '../hooks/use-preferences';

const copy = {
  en: {
    heading: 'Preferences', loading: 'Loading preferences…', checkFailed: 'We couldn’t load your preferences.',
    retry: 'Retry loading preferences', locale: 'Language', theme: 'Theme', system: 'System', light: 'Light', dark: 'Dark',
    saveLocale: 'Save language', saveTheme: 'Save theme', saving: 'Saving…', saved: 'Preference saved.',
    invalid: 'Choose a supported language and theme.', saveFailed: 'We couldn’t confirm your preference was saved. Try again.',
  },
  id: {
    heading: 'Preferensi', loading: 'Memuat preferensi…', checkFailed: 'Preferensi Anda tidak dapat dimuat.',
    retry: 'Coba muat preferensi lagi', locale: 'Bahasa', theme: 'Tema', system: 'Sistem', light: 'Terang', dark: 'Gelap',
    saveLocale: 'Simpan bahasa', saveTheme: 'Simpan tema', saving: 'Menyimpan…', saved: 'Preferensi tersimpan.',
    invalid: 'Pilih bahasa dan tema yang didukung.', saveFailed: 'Penyimpanan preferensi tidak dapat dikonfirmasi. Coba lagi.',
  },
};

const languages = { en: 'English', id: 'Bahasa Indonesia' };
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
  const [saving, setSaving] = useState<keyof Preferences>();
  const [feedback, setFeedback] = useState<'saved' | ReturnType<typeof authError<'saveFailed'>>>();
  const { preferences, loadError, retry, save } = state;
  const error = loadError === 'checkFailed' ? t.checkFailed
    : loadError ? authCopy[locale][loadError]
    : feedback === 'invalid' || feedback === 'saveFailed' ? t[feedback]
    : feedback && feedback !== 'saved' ? authCopy[locale][feedback] : undefined;

  function submit(event: FormEvent<HTMLFormElement>, field: keyof Preferences) {
    event.preventDefault();
    if (!preferences || controlsDisabled) return;
    const value = new FormData(event.currentTarget).get(field);
    const next = { ...preferences };
    if (field === 'locale' && (value === 'en' || value === 'id')) next.locale = value;
    else if (field === 'theme' && (value === 'system' || value === 'light' || value === 'dark')) next.theme = value;
    else return;

    void runSave(async () => {
      setSaving(field);
      setFeedback(undefined);
      try {
        if (await save(next)) {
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
                <option value="en" lang="en">{languages.en}</option>
                <option value="id" lang="id">{languages.id}</option>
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
            <button className="portal-button" type="submit" disabled={controlsDisabled}>{saving === 'theme' ? t.saving : t.saveTheme}</button>
          </form>
        </>
      )}
      {error && <p className="portal-error" role="alert">{error}</p>}
      {loadError && <button className="portal-secondary" type="button" disabled={controlsDisabled} onClick={retry}>{t.retry}</button>}
      <p role="status">{feedback === 'saved' ? t.saved : !preferences && !loadError ? t.loading : ''}</p>
    </section>
  );
}
