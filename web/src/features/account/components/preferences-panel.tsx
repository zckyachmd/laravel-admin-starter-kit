import { Activity, Bell, Clock, Globe, Settings2, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { reduceMotionOnDevice, setReduceMotionOnDevice } from '@/lib/motion-preference';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AccountPendingRows } from './account-page-skeleton';
import { AccountTimeZonePicker } from './account-time-zone-picker';
import { accountLayoutCopy, accountPreferencesCopy as copy } from '@/locales/account';
import { useId, useRef, useState, type FormEvent } from 'react';
import { authError } from '@/features/auth/api/auth-api';
import { localeNames, parseLocale, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { themeOrigin, type ThemeOrigin } from '@/lib/theme-transition';
import { AccountCardHeading } from './account-card-heading';
import type { Preferences } from '../api/preferences-api';
import type { usePreferences } from '../hooks/use-preferences';

const themes = ['system', 'light', 'dark'] as const;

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
    <AccountCardHeading id={heading} icon={Settings2} title={layout.preferencesTitle} description={layout.preferenceDescription} />
    {preferences && <PreferencesForm {...props} state={state} preferences={preferences} />}
    {!preferences && !loadError && <div role="status"><span className="sr-only">{t.loading}</span>
      <AccountPendingRows /></div>}
    {loadError && <Alert variant="destructive"><AlertDescription>{loadError === 'checkFailed' ? t.checkFailed : authCopy[props.locale][loadError]}</AlertDescription>
      <AlertAction><Button variant="secondary" disabled={props.controlsDisabled} onClick={retry}>{t.retry}</Button></AlertAction>
    </Alert>}
  </section>;
}

function PreferencesForm({ preferences, state, locale, clearOverride, controlsDisabled: disabled, runSave }: PanelProps & { preferences: Preferences }) {
  const t = copy[locale];
  const layout = accountLayoutCopy[locale];
  const controlsDisabled = disabled || state.coolingDown;
  const [languageDraft, setLanguage] = useState<Preferences['locale']>();
  const [themeDraft, setTheme] = useState<Preferences['theme']>();
  const [pushDraft, setPush] = useState<boolean>();
  const [reduced, setReduced] = useState(reduceMotionOnDevice);
  const [zoneDraft, setZone] = useState<string>();
  const language = languageDraft ?? preferences.locale;
  const theme = themeDraft ?? preferences.theme;
  const push = pushDraft ?? preferences.web_push_enabled ?? true;
  const zone = zoneDraft ?? preferences.timezone ?? '';
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<ReturnType<typeof authError<'saveFailed'>>>();
  const origin = useRef<ThemeOrigin>(undefined);
  const languageId = useId();
  const themeId = useId();
  const errorId = useId();
  const motionId = useId();
  const pushId = useId();
  const pushDescriptionId = useId();
  const motionDescriptionId = useId();
  const error = feedback === 'saveFailed' || feedback === 'invalid' ? t[feedback] : feedback ? authCopy[locale][feedback] : undefined;
  const changed = language !== preferences.locale || theme !== preferences.theme || zone.trim() !== (preferences.timezone ?? '')
    || push !== (preferences.web_push_enabled ?? true);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled || !changed) return;
    const clickOrigin = origin.current;
    origin.current = undefined;
    void runSave(async () => {
      setSaving(true);
      setFeedback(undefined);
      try {
        const saved = await state.save({
          ...(language !== preferences.locale ? { locale: language } : {}),
          ...(themeDraft && themeDraft !== preferences.theme ? { theme: themeDraft } : {}),
          ...(zoneDraft !== undefined && zone.trim() !== (preferences.timezone ?? '') ? { timezone: zone.trim() || null } : {}),
          ...(pushDraft !== undefined && push !== (preferences.web_push_enabled ?? true) ? { web_push_enabled: push } : {}),
        }, clickOrigin);
        if (saved) {
          setLanguage(undefined);
          setTheme(undefined);
          setPush(undefined);
          setZone(undefined);
          if (languageDraft !== undefined) clearOverride();
          toast.success(copy[languageDraft === undefined ? locale : saved.locale].saved, { id: 'account-preferences-saved' });
        }
      } catch (error) {
        setFeedback(authError(error, 'saveFailed'));
      } finally {
        setSaving(false);
      }
    });
  }

  return <form method="post" onSubmit={submit} aria-busy={saving}>
    <div className="account-row"><span className="account-row-icon"><Globe aria-hidden="true" /></span>
      <span className="account-row-copy"><strong id={languageId}>{t.locale}</strong><small>{layout.localeDescription}</small></span>
      <Select name="locale" value={language} disabled={controlsDisabled}
        onValueChange={(value) => { const next = parseLocale(value); if (next) setLanguage(next === preferences.locale ? undefined : next); }}>
        <SelectTrigger className="account-language-select" aria-labelledby={languageId}><SelectValue lang={language}>{localeNames[language]}</SelectValue></SelectTrigger>
        <SelectContent align="end"><SelectGroup>
          <SelectItem value="en" lang="en">{localeNames.en}</SelectItem>
          <SelectItem value="id" lang="id">{localeNames.id}</SelectItem>
        </SelectGroup></SelectContent>
      </Select>
    </div>
    <div className="account-row"><span className="account-row-icon"><Sun aria-hidden="true" /></span>
      <span className="account-row-copy"><strong id={themeId}>{t.theme}</strong><small>{layout.themeDescription}</small></span>
      <fieldset aria-labelledby={themeId} disabled={controlsDisabled}>
        {themes.map((choice) => <label key={choice}><input className="sr-only" type="radio" name="theme" value={choice}
          checked={theme === choice} onChange={() => setTheme(choice === preferences.theme ? undefined : choice)} /><span>{t[choice]}</span></label>)}
      </fieldset>
    </div>
    <div className="account-row"><span className="account-row-icon"><Clock aria-hidden="true" /></span>
      <span className="account-row-copy"><strong>{layout.timezone}</strong><small>{layout.timezoneDescription}</small></span>
      <AccountTimeZonePicker locale={locale} value={zone} disabled={controlsDisabled} onChange={(next) => setZone(next === (preferences.timezone ?? '') ? undefined : next)} />
    </div>
    <label className="account-row">
      <span className="account-row-icon"><Activity aria-hidden="true" /></span>
      <span className="account-row-copy"><strong id={motionId}>{t.reduceMotion}</strong><small id={motionDescriptionId}>{t.reduceMotionHint}</small></span>
      <Switch checked={reduced} aria-labelledby={motionId} aria-describedby={motionDescriptionId} onChange={(event) => {
        const next = event.target.checked;
        setReduceMotionOnDevice(next);
        setReduced(next);
        toast.success(next ? t.motionReduced : t.motionSystem, { id: 'account-motion-preference' });
      }} />
    </label>
    <label className="account-row">
      <span className="account-row-icon"><Bell aria-hidden="true" /></span>
      <span className="account-row-copy"><strong id={pushId}>{t.webPush}</strong><small id={pushDescriptionId}>{t.webPushHint}</small></span>
      <Switch checked={push} disabled={controlsDisabled} aria-labelledby={pushId} aria-describedby={pushDescriptionId}
        onChange={(event) => setPush(event.target.checked === (preferences.web_push_enabled ?? true) ? undefined : event.target.checked)} />
    </label>
    {error && <Alert variant="destructive" id={errorId}><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="account-dialog-footer">{changed &&
      <p className="mr-auto self-center text-sm ui-muted" role="status">{layout.unsaved}</p>}
      <Button type="submit" disabled={controlsDisabled || !changed}
        onClick={(event) => { origin.current = themeOrigin(event.currentTarget, event); }}>{saving ? t.saving : layout.savePreferences}</Button></div>
  </form>;
}
