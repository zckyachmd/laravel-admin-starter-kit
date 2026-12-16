import { publicAppName, publicBrandLogo } from '@/lib/public-brand';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { LanguageFlag } from '@/components/language-flag';
import { Button } from '@/components/ui/button';
import { localeNames, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { AuthThemeToggle } from './auth-theme-toggle';
import './auth-shell.css';
import './auth-header.css';

const languages: readonly Locale[] = ['en', 'id'];

export function AuthHeader({ locale, onChangeLocale, disabled = false }: {
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const disclosure = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<Partial<Record<Locale, HTMLButtonElement>>>({});
  const copy = authCopy[locale];
  const appName = publicAppName(locale);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    options.current[locale]?.focus();

    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !disclosure.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open, locale]);

  function closeWithFocus() {
    trigger.current?.focus();
    setOpen(false);
  }

  function handleKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const { key } = event;
    if (!open) {
      if (!disabled && (key === 'ArrowDown' || key === 'ArrowUp')) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (key === 'Escape') {
      event.preventDefault();
      closeWithFocus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    const index = languages.findIndex((language) => options.current[language] === document.activeElement);
    let next = 0;
    if (key === 'End') next = languages.length - 1;
    else if (key !== 'Home' && index >= 0) {
      next = (index + (key === 'ArrowDown' ? 1 : -1) + languages.length) % languages.length;
    }
    options.current[languages[next] ?? locale]?.focus();
  }

  return (
    <header className="auth-header">
      <div className="portal-brand">
        {publicBrandLogo && !logoFailed
          ? <img className="auth-brand-logo" src={publicBrandLogo} width={34} height={34} alt="" onError={() => setLogoFailed(true)} />
          : <span aria-hidden="true" className="portal-mark">{appName.match(/\p{L}|\p{N}/u)?.[0].toUpperCase() ?? 'A'}</span>}
        <span>{appName}</span>
      </div>
      <div className="auth-header-controls">
        <div className="auth-language-menu" ref={disclosure} onKeyDown={handleKeyboard}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
          }}>
          <Button ref={trigger} variant="secondary" className="auth-language-trigger" disabled={disabled}
            aria-label={copy.language + ': ' + localeNames[locale]} aria-expanded={open} aria-controls={id}
            onClick={() => setOpen(!open)}>
            <LanguageFlag locale={locale} />
          </Button>
          <div id={id} hidden={!open} className="auth-language-options" role="group" aria-label={copy.language}>
            {languages.map((language) => (
              <button type="button" key={language} lang={language} className="auth-language-option"
                aria-pressed={language === locale} disabled={disabled}
                ref={(node) => {
                  if (node) options.current[language] = node;
                  else delete options.current[language];
                }}
                onClick={() => {
                  closeWithFocus();
                  onChangeLocale(language);
                }}>
                <LanguageFlag locale={language} /><span>{localeNames[language]}</span>
                {language === locale && <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m4 12 5 5 11-11" /></svg>}
              </button>
            ))}
          </div>
        </div>
        <AuthThemeToggle locale={locale} />
      </div>
    </header>
  );
}
