import { TriangleAlertIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import { type DirectoryUser, InvalidStatusFields, maxReasonLength, statusReasons, type StatusReason, updateUserStatus } from '../api/users-api';

export function canChangeUserStatus(user: DirectoryUser, accountId: string): boolean {
  const revision = user.status_revision;
  return user.id !== accountId && !user.is_admin && !user.platform_role && !user.requires_setup
    && revision !== undefined && Number.isSafeInteger(revision) && revision >= 0;
}

export function ChangeUserStatus({ user, accountId, locale, expireSession, close, saved, restoreFocus, refresh }: {
  user: DirectoryUser; accountId: string; refresh: () => void; locale: Locale; expireSession: () => void; close: () => void; saved: () => void; restoreFocus: () => void;
}) {
  const copy = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const [reason, setReason] = useState<StatusReason>();
  const [detail, setDetail] = useState('');
  const [invalid, setInvalid] = useState<{ reason?: boolean; detail?: boolean }>({});
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const working = useRef<AbortController>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  useLayoutEffect(() => () => { working.current?.abort(); working.current = null; }, [accountId, user.id, user.status_revision]);
  const cancel = useRef<HTMLButtonElement>(null);
  const reasonField = useRef<HTMLButtonElement>(null);
  const detailField = useRef<HTMLTextAreaElement>(null);
  const action = user.is_disabled ? copy.activate : copy.deactivate;

  async function submit() {
    const revision = user.status_revision;
    if (working.current || error || revision === undefined || !Number.isSafeInteger(revision) || revision < 0) return;
    if (!reason || !detail.trim()) {
      setInvalid({ reason: !reason, detail: !detail.trim() });
      (reason ? detailField : reasonField).current?.focus();
      return;
    }
    const controller = new AbortController();
    working.current = controller;
    setPending(true);
    setInvalid({});
    try {
      await updateUserStatus(user.id, !user.is_disabled, reason, detail.trim(), accountId, revision, controller.signal);
      if (!controller.signal.aborted) saved();
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (cause instanceof InvalidStatusFields) {
        const category = cause.fields.includes('status.reason');
        setInvalid({ reason: category, detail: cause.fields.includes('status.reason_detail') });
        requestAnimationFrame(() => { if (!controller.signal.aborted) (category ? reasonField : detailField).current?.focus(); });
      } else {
        const status = cause instanceof ApiHttpError ? cause.status : undefined;
        if (status === 409 || status === 404) setNeedsRefresh(true);
        if (status === 401) expireSession();
        else setError(status === 403 ? ui.changeForbidden : status === 409 || status === 404 ? ui.changeConflict
          : status === 419 ? ui.changeExpired : status === 503 ? copy.unavailable : ui.changeUncertain);
      }
    } finally {
      if (working.current === controller) working.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return <Dialog open onOpenChange={(next) => { if (!next && !working.current) close(); }}>
    <DialogContent layer="above-drawer" className="users-dialog users-status-confirmation" placement="responsive"
      onOpenAutoFocus={(event) => { event.preventDefault(); cancel.current?.focus(); }}
      onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <DialogHeader title={action + '?'} closeLabel={ui.close} />
      <div className="users-dialog-body">
        <DialogDescription className="users-dialog-person"><strong>{user.name}</strong><span>{user.email}</span></DialogDescription>
        <Alert variant={user.is_disabled ? 'default' : 'destructive'} dismissible={false}><TriangleAlertIcon aria-hidden="true" />
          <AlertDescription><strong className="block">{ui.statusChangeScope}</strong>{user.is_disabled ? ui.activateDetails : ui.deactivateDetails}</AlertDescription>
        </Alert>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <form className="users-status-form" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate aria-busy={pending}>
          <Field>
            <FieldLabel htmlFor="users-status-reason">{ui.reasonCategory} <span aria-hidden="true">*</span></FieldLabel>
            <Select value={reason ?? ''} onValueChange={(next) => {
              const valid = statusReasons.find((reason) => reason === next);
              if (valid) { setReason(valid); setInvalid((previous) => ({ ...previous, reason: false })); }
            }} disabled={pending} required>
              <SelectTrigger id="users-status-reason" ref={reasonField} aria-invalid={invalid.reason || undefined}
                aria-describedby={invalid.reason ? 'users-status-category-error' : undefined}><SelectValue placeholder={ui.chooseReason} /></SelectTrigger>
              <SelectContent layer="above-dialog">{statusReasons.map((item) => <SelectItem value={item} key={item}>{ui.reasons[item]}</SelectItem>)}</SelectContent>
            </Select>
            {invalid.reason && <FieldError id="users-status-category-error">{ui.categoryMissing}</FieldError>}
          </Field>
          <Field>
            <FieldLabel htmlFor="users-status-detail">{ui.reasonDetail} <span aria-hidden="true">*</span></FieldLabel>
            <textarea className="ui-input" id="users-status-detail" ref={detailField} rows={3} maxLength={maxReasonLength}
              value={detail} disabled={pending} required aria-invalid={invalid.detail || undefined}
              aria-describedby={invalid.detail ? 'users-status-detail-error' : 'users-status-hint'}
              onChange={(event) => { setDetail(event.target.value); setInvalid((previous) => ({ ...previous, detail: false })); }} />
            {invalid.detail ? <FieldError id="users-status-detail-error">{ui.reasonMissing}</FieldError>
              : <p id="users-status-hint" className="ui-muted">{ui.reasonHint}</p>}
          </Field>
          <div className="users-dialog-actions">
            <Button variant="secondary" ref={cancel} disabled={pending} onClick={close}>{copy.cancel}</Button>
            {needsRefresh && <Button variant="secondary" onClick={() => { close(); refresh(); }}>{ui.refreshAfterConflict}</Button>}
          <Button type="submit" className={!user.is_disabled ? 'users-destructive' : undefined} disabled={pending || Boolean(error)}>
              {pending ? copy.saving : action}
            </Button>
          </div>
        </form>
      </div>
    </DialogContent>
  </Dialog>;
}
