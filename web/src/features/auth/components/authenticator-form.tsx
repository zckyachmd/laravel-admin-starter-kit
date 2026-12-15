import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { cn } from '@/lib/utils';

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
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [method, setMethod] = useState<'totp' | 'recovery'>('totp');
  const [code, setCode] = useState('');
  const recovery = recoveryAvailable && method === 'recovery';
  const invalid = notice === 'authenticatorInvalid' || notice === 'recoveryCodeInvalid';
  useEffect(() => { input.current?.focus(); }, []);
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

  function selectMethod(next: typeof method) {
    setMethod(next);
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
      <p className="portal-muted">{recovery ? copy.recoveryCodeDescription : copy.authenticatorDescription}</p>
      <form method="post" className="portal-form gap-3!" onSubmit={submit} aria-busy={busy}>
        {recoveryAvailable && (
          <fieldset className="mb-2 grid w-full min-w-0 grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-1" disabled={busy}>
            <legend className="sr-only">{copy.verificationMethod}</legend>
            {(['totp', 'recovery'] as const).map((option) => (
              <label key={option} className="min-w-0 cursor-pointer">
                <input className="peer sr-only" type="radio" name={id + '-method'} value={option}
                  checked={method === option} onChange={() => selectMethod(option)} />
                <span className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-transparent px-1.5 text-center text-xs font-semibold text-[var(--muted)] peer-checked:border-[var(--line)] peer-checked:bg-[var(--panel)] peer-checked:text-[var(--text)] peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ring)]">
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="shrink-0">
                    {option === 'totp' ? <path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Zm-3-10 2 2 4-4" /> : <path d="M15 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-1.5 3.5L21 19v2h-3v-3h-3v-3" />}
                  </svg>
                  {option === 'totp' ? copy.authenticatorTab : copy.recoveryCodeLabel}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="portal-field">
          <label htmlFor={id}>{recovery ? copy.recoveryCodeLabel : copy.authenticatorCode}</label>
          {recovery ? (
            <input key="recovery" {...fieldProps} className="portal-input h-12 text-left aria-invalid:border-[var(--destructive)]!"
              type="text" autoComplete="off" autoCapitalize="none" pattern="[A-Za-z0-9]{10}-[A-Za-z0-9]{10}"
              maxLength={21} placeholder={copy.recoveryCodePlaceholder} onChange={(event) => setCode(event.target.value)} />
          ) : (
            <div className="group relative">
              <input key="totp" {...fieldProps} className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
                type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
                onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))} />
              <div className="grid w-full grid-cols-6 gap-1.5 sm:gap-2" aria-hidden="true">
                {Array.from({ length: 6 }, (_, index) => (
                  <span key={index} className={cn(
                    'grid h-12 min-w-0 place-items-center rounded-lg border text-lg tabular-nums',
                    invalid ? 'border-[var(--destructive)]' : 'border-[var(--control)]',
                    index === Math.min(code.length, 5) && 'group-focus-within:outline-2 group-focus-within:outline-offset-1 group-focus-within:outline-[var(--ring)]',
                  )}>{code[index]}</span>
                ))}
              </div>
            </div>
          )}
          <p id={id + '-feedback'} role={notice ? 'alert' : undefined} className={cn(
            'min-h-8 text-xs font-medium',
            notice ? 'text-[var(--destructive)]' : 'text-[var(--muted)]',
          )}>
            {notice ? copy[notice] : recovery ? copy.recoveryCodeHelp : copy.authenticatorHelp}
          </p>
        </div>
        <Button className="w-full" type="submit" disabled={busy}>{busy ? copy.authenticatorVerifying : copy.authenticatorVerify}</Button>
        <Button className="w-full border-transparent! bg-transparent! hover:underline" variant="secondary" disabled={busy}
          onClick={onBack}>{copy.authenticatorBack}</Button>
      </form>
    </>
  );
}
