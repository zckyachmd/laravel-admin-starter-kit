import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { localeNames, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { AuthThemeToggle } from './auth-theme-toggle';
import './auth-header.css';

const languages: readonly Locale[] = ['en', 'id'];

function Flag({ locale }: { locale: Locale }) {
  const dimensions = { 'aria-hidden': true, width: 20, height: 14, viewBox: '0 0 20 14', className: 'portal-auth-flag' } as const;
  if (locale === 'id') return (
    <svg {...dimensions}><path fill="#fff" d="M0 0h20v14H0z" /><path fill="#d6202b" d="M0 0h20v7H0z" /></svg>
  );

  return (
    <svg {...dimensions}>
      <path fill="#18366c" d="M0 0h20v14H0z" />
      <path stroke="#fff" strokeWidth="3.1" d="m0 0 20 14M20 0 0 14" />
      <path stroke="#ce2841" strokeWidth="1.15" d="m0 0 20 14M20 0 0 14" />
      <path stroke="#fff" strokeWidth="4.8" d="M10 0v14M0 7h20" />
      <path stroke="#ce2841" strokeWidth="2.7" d="M10 0v14M0 7h20" />
    </svg>
  );
}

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
    <header className="portal-auth-header">
      <div className="portal-brand"><span aria-hidden="true" className="portal-mark">P</span><span>Laravel Portal Starter Kit</span></div>
      <div className="portal-auth-header-controls">
        <div className="portal-auth-language-menu" ref={disclosure} onKeyDown={handleKeyboard}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
          }}>
          <Button ref={trigger} variant="secondary" className="portal-auth-language-trigger" disabled={disabled}
            aria-label={copy.language + ': ' + localeNames[locale]} aria-expanded={open} aria-controls={id}
            onClick={() => setOpen(!open)}>
            <Flag locale={locale} /><span aria-hidden="true">{locale.toUpperCase()}</span>
            <svg aria-hidden="true" className="portal-auth-language-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </Button>
          <div id={id} hidden={!open} className="portal-auth-language-options" role="group" aria-label={copy.language}>
            {languages.map((language) => (
              <button type="button" key={language} lang={language} className="portal-auth-language-option"
                aria-pressed={language === locale} disabled={disabled}
                ref={(node) => {
                  if (node) options.current[language] = node;
                  else delete options.current[language];
                }}
                onClick={() => {
                  closeWithFocus();
                  if (language !== locale) onChangeLocale(language);
                }}>
                <Flag locale={language} /><span>{localeNames[language]}</span>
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
