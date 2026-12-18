import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { ApiHttpError } from '@/lib/api/errors';
import { teamIndexCopy } from '@/locales/teams';
import type { Locale } from '@/locales';
import { createTeam, CreateTeamValidationError, type IndexTeam } from '../api/team-index-api';

export function CreateTeamDialog({ accountId, locale, close, restoreFocus, expireSession, created }: {
  accountId: string; locale: Locale; close: () => void; restoreFocus: () => void; expireSession: () => void;
  created: (team: IndexTeam) => void;
}) {
  const t = teamIndexCopy[locale];
  const id = useId();
  const mutation = useRef<AbortController>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState<readonly ('name' | 'description')[]>([]);
  useEffect(() => () => mutation.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.current || !name.trim()) return;
    const controller = new AbortController();
    mutation.current = controller;
    setBusy(true);
    setError('');
    setFields([]);
    try {
      const team = await createTeam(accountId, { name: name.trim(), ...(description.trim() ? { description: description.trim() } : {}) }, controller.signal);
      if (!controller.signal.aborted) created(team);
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiHttpError && [401, 409].includes(cause.status)) expireSession();
      else if (cause instanceof CreateTeamValidationError) {
        setFields(cause.fields);
        setError(t.invalid);
      } else setError(t.createFailed);
    } finally {
      if (!controller.signal.aborted) {
        mutation.current = null;
        setBusy(false);
      }
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.current) close(); }}>
    <DialogContent placement="responsive" size="compact" onPointerDownOutside={(event) => event.preventDefault()}
      onEscapeKeyDown={(event) => { if (mutation.current) event.preventDefault(); }}
      onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <DialogHeader title={t.create} closeLabel={t.close} />
      <form className="users-dialog-body users-status-form" onSubmit={(event) => void submit(event)}>
        <DialogDescription>{t.createDescription}</DialogDescription>
        <Field>
          <FieldLabel htmlFor={id + '-name'}>{t.nameField}</FieldLabel>
          <input id={id + '-name'} className="ui-input" name="name" value={name} required maxLength={120} disabled={busy}
            aria-invalid={fields.includes('name') || undefined} aria-describedby={fields.includes('name') ? id + '-error' : undefined}
            onChange={(event) => setName(event.currentTarget.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor={id + '-desc'}>{t.descriptionField}</FieldLabel>
          <textarea id={id + '-desc'} className="ui-input" name="description" value={description} rows={2} maxLength={500} disabled={busy}
            aria-invalid={fields.includes('description') || undefined} aria-describedby={fields.includes('description') ? id + '-error' : undefined}
            onChange={(event) => setDescription(event.currentTarget.value)} />
        </Field>
        {error && <FieldError id={id + '-error'}>{error}</FieldError>}
        <div className="users-dialog-actions">
          <Button variant="secondary" disabled={busy} onClick={close}>{t.cancel}</Button>
          <Button type="submit" disabled={busy || !name.trim()} aria-busy={busy}>{t.create}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
