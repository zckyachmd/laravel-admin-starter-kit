import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { authenticatorMethodCopy as enAuthenticatorMethodCopy } from '@/locales/en/authenticator';
import { authenticatorMethodCopy as idAuthenticatorMethodCopy } from '@/locales/id/authenticator';
import { cn } from '@/lib/utils';
import { AuthBackButton } from './auth-back-button';

type AuthenticatorFormProps = {
  locale: Locale;
  recoveryAvailable: boolean;
  busy: boolean;
  notice?: keyof typeof authCopy.en;
  onVerify: (code: string, recovery: boolean) => void;
  onChangeMethod: () => void;
  onBack: () => void;
};

export function AuthenticatorForm({
  locale, recoveryAvailable, busy, notice, onVerify, onChangeMethod, onBack,
}: AuthenticatorFormProps) {
  const copy = authCopy[locale];
  const methodCopy = locale === 'id' ? idAuthenticatorMethodCopy : enAuthenticatorMethodCopy;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [method, setMethod] = useState<'totp' | 'recovery'>('totp');
  const [code, setCode] = useState('');
  const recovery = recoveryAvailable && method === 'recovery';
  const invalid = notice === 'authenticatorInvalid' || notice === 'recoveryCodeInvalid';
  useEffect(() => { input.current?.focus(); }, [recovery]);
  useEffect(() => {
    if (invalid && !busy) input.current?.focus();
  }, [invalid, busy]);

  const fieldProps = {
    ref: input,
    id,
    name: 'code',
    value: code,
    required: true,
    disabled: busy,
    spellCheck: false,
    'aria-invalid': invalid || undefined,
    'aria-describedby': id + '-feedback',
  };

  function switchMethod() {
    if (busy || !recoveryAvailable) return;
    setMethod(recovery ? 'totp' : 'recovery');
    setCode('');
    onChangeMethod();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    onVerify(code, recovery);
    setCode('');
  }

  return (
    <>
      <AuthBackButton className="auth-back--top" onClick={onBack} disabled={busy}>{copy.authenticatorBack}</AuthBackButton>
      <h1 className="ui-title" id="auth-title">{copy.authenticator}</h1>
      <p className="ui-muted">{recovery ? copy.recoveryCodeDescription : copy.authenticatorDescription}</p>
      <form method="post" className="ui-form gap-3!" onSubmit={submit} aria-busy={busy}>
        <div className="ui-field">
          <label htmlFor={id}>{recovery ? copy.recoveryCodeLabel : copy.authenticatorCode}</label>
          <div className="group relative w-full">
            {recovery ? (
              <input key="recovery" {...fieldProps} className="ui-input absolute inset-0 h-full text-left aria-invalid:border-[var(--destructive)]!"
                type="text" autoComplete="off" autoCapitalize="none" pattern="[A-Za-z0-9]{10}-[A-Za-z0-9]{10}"
                maxLength={21} placeholder={copy.recoveryCodePlaceholder} onChange={(event) => setCode(event.target.value)} />
            ) : (
              <input key="totp" {...fieldProps} className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
                type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
                onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))} />
            )}
            <div className={cn('grid w-full grid-cols-[repeat(3,minmax(0,1fr))_auto_repeat(3,minmax(0,1fr))] gap-1.5 before:col-start-4 before:row-start-1 before:self-center before:text-[var(--muted)] before:content-["-"] sm:gap-2', recovery && 'invisible')} aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <span key={index} className={cn(
                  'grid h-[clamp(52px,8vw,60px)] min-w-0 place-items-center rounded-lg border text-xl tabular-nums',
                  invalid ? 'border-[var(--destructive)]' : 'border-[var(--control)]',
                  index === Math.min(code.length, 5) && 'group-focus-within:outline-2 group-focus-within:outline-offset-1 group-focus-within:outline-[var(--ring)]',
                )}>{recovery ? null : code[index]}</span>
              ))}
            </div>
          </div>
          <p id={id + '-feedback'} role={notice ? 'alert' : undefined} className={cn(
            'min-h-8 text-xs font-medium',
            notice ? 'text-[var(--destructive)]' : 'text-[var(--muted)]',
          )}>
            {notice ? copy[notice] : recovery ? copy.recoveryCodeHelp : copy.authenticatorHelp}
          </p>
        </div>
        <Button className="w-full" type="submit" disabled={busy}>{busy ? copy.authenticatorVerifying : copy.authenticatorVerify}</Button>
        {recoveryAvailable && (
          <Button variant="secondary" disabled={busy} onClick={switchMethod}
            className="mx-auto min-h-11 border-transparent! bg-transparent! px-3 text-center hover:underline">
            {recovery ? methodCopy.useTotp : methodCopy.useRecovery}
          </Button>
        )}
      </form>
    </>
  );
}
