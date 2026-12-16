import { useId, useState, type ComponentProps } from 'react';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';

import type { Locale } from '@/locales';
import { passwordVisibilityCopy as enPasswordVisibilityCopy } from '@/locales/en/components';
import { passwordVisibilityCopy as idPasswordVisibilityCopy } from '@/locales/id/components';

type PasswordInputProps = Omit<ComponentProps<'input'>, 'type'> & {
  locale: Locale;
};

export function PasswordInput({ id, disabled, readOnly, locale, ...props }: PasswordInputProps) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const [visible, setVisible] = useState(false);
  const shown = visible && !disabled && !readOnly;
  const copy = locale === 'id' ? idPasswordVisibilityCopy : enPasswordVisibilityCopy;
  const toggleLabel = shown ? copy.hide : copy.show;

  return (
    <InputGroup data-invalid={props['aria-invalid'] === true || props['aria-invalid'] === 'true' || undefined}>
      <InputGroupInput {...props} id={inputId} disabled={disabled} readOnly={readOnly} type={shown ? 'text' : 'password'} />
      <div data-slot="input-group-addon" data-align="inline-end">
        <InputGroupButton
          type="button" tabIndex={-1} className="portal-password-toggle" aria-controls={inputId} aria-label={toggleLabel} title={toggleLabel}
          disabled={disabled || readOnly} onClick={() => setVisible(!shown)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
            {shown ? <>
              <path d="m3 3 18 18M10.6 6.1A12 12 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.1 3.7M6.4 6.9C3.7 8.5 2 12 2 12s3.5 6 10 6c1.5 0 2.8-.3 4-.9" />
            </> : <>
              <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
              <circle cx="12" cy="12" r="2.5" />
            </>}
          </svg>
        </InputGroupButton>
      </div>
    </InputGroup>
  );
}
