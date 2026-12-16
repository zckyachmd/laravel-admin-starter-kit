import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { accountLayoutCopy } from '@/locales/account';
import type { Locale } from '@/locales';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { ApiHttpError } from '@/lib/api/errors';
import { prepareAvatar, writeAvatar } from '../api/avatar-api';

export function AccountAvatarDialog({ locale, accountId, avatar, hasAvatar, close, trigger, onChange, onExpired }: {
  locale: Locale; accountId: number; avatar?: string; hasAvatar: boolean; close: () => void;
  trigger: RefObject<HTMLButtonElement | null>; onChange: (hasAvatar: boolean) => void; onExpired: () => void;
}) {
  const t = accountLayoutCopy[locale];
  const [draft, setDraft] = useState<{ blob: Blob; url: string }>();
  const [error, setError] = useState<'photoInvalid' | 'photoError'>();
  const [mode, setMode] = useState<'edit' | 'delete'>('edit');
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const selection = useRef(0);
  const request = useRef<AbortController | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const description = useId();
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft.url); }, [draft]);
  useEffect(() => () => { selection.current++; request.current?.abort(); }, []);
  useEffect(() => { if (mode === 'delete') cancel.current?.focus(); }, [mode]);

  async function select(file?: File) {
    if (!file || request.current) return;
    const revision = ++selection.current;
    setError(undefined);
    setPreparing(true);
    try {
      const blob = await prepareAvatar(file);
      if (revision === selection.current) setDraft({ blob, url: URL.createObjectURL(blob) });
    } catch {
      if (revision === selection.current) { setDraft(undefined); setError('photoInvalid'); }
    } finally {
      if (revision === selection.current) setPreparing(false);
    }
  }

  async function save() {
    if (request.current || (mode === 'edit' && !draft)) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      await writeAvatar(accountId, mode === 'delete' ? undefined : draft?.blob, controller.signal);
      if (!controller.signal.aborted) onChange(mode !== 'delete');
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && [401, 409].includes(error.status)) onExpired();
      else setError('photoError');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = null;
    }
  }

  const preview = draft?.url ?? avatar;
  const deleting = mode === 'delete';
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
    <DialogContent role={deleting ? 'alertdialog' : undefined} aria-describedby={description} onCloseAutoFocus={(event) => {
      event.preventDefault(); trigger.current?.focus();
    }}>
      <DialogHeader title={deleting ? t.deletePhoto : hasAvatar ? t.managePhoto : t.addPhoto} closeLabel={t.close} />
      <div className="account-dialog-body" aria-busy={busy || preparing}>
        <DialogDescription id={description}>{deleting ? t.deletePhotoHint : t.photoHint}</DialogDescription>
        {!deleting && <>
          {preview && <img className="account-preview-image" src={preview} alt="" />}
          <label className="ui-field account-photo-picker" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            event.preventDefault(); void select(event.dataTransfer.files[0]);
          }}><span>{t.photoFile}</span><input className="ui-input" type="file" accept="image/jpeg,image/png,image/webp"
            disabled={busy} onChange={(event) => { void select(event.currentTarget.files?.[0]); }} /></label>
        </>}
        {error && <Alert variant="destructive"><AlertDescription>{t[error]}</AlertDescription></Alert>}
        <div className="account-dialog-footer">
          {!deleting && hasAvatar && <Button className="mr-auto account-danger" variant="secondary" disabled={busy || preparing}
            onClick={() => { setError(undefined); setMode('delete'); }}>{t.deletePhoto}</Button>}
          <Button ref={cancel} variant="secondary" disabled={busy} onClick={() => {
            if (deleting) { setMode('edit'); setError(undefined); } else close();
          }}>{t.cancel}</Button>
          <Button className={deleting ? 'account-danger' : undefined} variant={deleting ? 'secondary' : 'default'}
            disabled={busy || preparing || (!deleting && !draft)} onClick={() => { void save(); }}>{deleting ? t.deletePhoto : t.savePhoto}</Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
