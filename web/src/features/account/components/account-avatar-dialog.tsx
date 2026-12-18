import { ChevronRight, ImagePlus } from 'lucide-react';
import { AccountAvatar } from '@/components/account-avatar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { accountLayoutCopy } from '@/locales/account';
import type { Locale } from '@/locales';
import { useEffect, useId, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { ApiHttpError } from '@/lib/api/errors';
import { writeAvatar } from '../api/avatar-api';
import { centeredCrop, decodeAvatar, drawAvatar, encodeAvatar } from '../avatar-crop';

export function AccountAvatarDialog({ locale, accountId, avatar, name, email, hasAvatar, close, trigger, onChange, onExpired }: {
  locale: Locale; accountId: string; avatar?: string; name: string; email: string; hasAvatar: boolean; close: () => void;
  trigger: RefObject<HTMLButtonElement | null>; onChange: (hasAvatar: boolean) => void; onExpired: () => void;
}) {
  const t = accountLayoutCopy[locale];
  const [draft, setDraft] = useState<ImageBitmap>();
  const [crop, setCrop] = useState(centeredCrop);
  const cropArea = useRef<HTMLCanvasElement>(null);
  const thumbnail = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number }>(undefined);
  const [error, setError] = useState<'photoInvalid' | 'photoError'>();
  const [mode, setMode] = useState<'edit' | 'delete'>('edit');
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const selection = useRef(0);
  const request = useRef<AbortController | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const description = useId();
  const keys = useId();
  useEffect(() => () => draft?.close(), [draft]);
  useEffect(() => {
    if (!draft || !cropArea.current || !thumbnail.current) return;
    drawAvatar(cropArea.current, draft, crop);
    drawAvatar(thumbnail.current, draft, crop);
  }, [crop, draft, mode]);
  useEffect(() => () => { selection.current++; request.current?.abort(); }, []);
  useEffect(() => { if (mode === 'delete') cancel.current?.focus(); }, [mode]);

  async function select(file?: File) {
    if (!file || request.current) return;
    const revision = ++selection.current;
    setError(undefined);
    setPreparing(true);
    try {
      const bitmap = await decodeAvatar(file);
      if (revision === selection.current) { setCrop(centeredCrop); setDraft(bitmap); }
      else bitmap.close();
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
      const blob = mode === 'edit' && draft ? await encodeAvatar(draft, crop) : undefined;
      if (controller.signal.aborted) return;
      await writeAvatar(accountId, blob, controller.signal);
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

  const deleting = mode === 'delete';
  function pan(dx: number, dy: number) {
    const bound = (value: number) => Math.max(0, Math.min(100, value));
    setCrop((current) => ({ ...current, x: bound(current.x + dx), y: bound(current.y + dy) }));
  }

  function dragPhoto(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current || drag.current.id !== event.pointerId || busy) return;
    pan((drag.current.x - event.clientX) / 2, (drag.current.y - event.clientY) / 2);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
    <DialogContent className={deleting ? "account-photo-delete" : draft ? "account-photo-crop" : undefined} role={deleting ? 'alertdialog' : 'dialog'} aria-describedby={description} onCloseAutoFocus={(event) => {
      event.preventDefault(); trigger.current?.focus();
    }}>
      <DialogHeader title={deleting ? t.photoDeleteTitle : draft ? t.cropTitle : hasAvatar ? t.managePhoto : t.addPhoto} closeLabel={t.close} />
      <div className="account-dialog-body" aria-busy={busy || preparing}>
        <DialogDescription id={description}>{deleting ? t.deletePhotoHint : draft ? t.cropHint : t.photoHint}</DialogDescription>
        {deleting && <div className="account-photo-change" aria-hidden="true">
          <AccountAvatar name={name} email={email} locale={locale} src={avatar} /><ChevronRight size={16} />
          <AccountAvatar name={name} email={email} locale={locale} />
        </div>}
        {!deleting && draft && <div className="account-crop-editor">
          <div className="account-crop-square">
            <canvas ref={cropArea} tabIndex={busy ? -1 : 0} aria-label={t.cropTitle} aria-describedby={keys}
              onPointerDown={(event) => {
                if (busy) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
              }} onPointerMove={dragPhoto} onLostPointerCapture={() => { drag.current = undefined; }}
              onKeyDown={(event) => {
                if (busy) return;
                if (event.key === 'ArrowLeft') pan(5, 0);
                else if (event.key === 'ArrowRight') pan(-5, 0);
                else if (event.key === 'ArrowUp') pan(0, 5);
                else if (event.key === 'ArrowDown') pan(0, -5);
                else return;
                event.preventDefault();
              }} />
          </div>
          <div className="account-crop-controls">
            <strong>{t.cropPreview}</strong><canvas ref={thumbnail} aria-hidden="true" />
            <label className="ui-field"><span>{t.cropZoom}</span><input type="range" min={1} max={3} step={0.1}
              value={crop.zoom} disabled={busy} onChange={(event) => {
                const zoom = Number(event.target.value);
                setCrop((current) => ({ ...current, zoom }));
              }} /></label>
            <p id={keys} className="ui-muted text-sm">{t.cropKeys}</p>
          </div>
        </div>}
        {!deleting && !draft && avatar && <img className="account-preview-image" src={avatar} alt="" />}
        {!deleting && <label className="ui-field account-photo-picker" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
          event.preventDefault(); void select(event.dataTransfer.files[0]);
        }}><span><ImagePlus size={16} aria-hidden="true" />{t.photoFile}</span>
          <input className="ui-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
            onChange={(event) => { void select(event.currentTarget.files?.[0]); }} /></label>}
        {busy && <Alert role="status" dismissible={false}><AlertDescription>{deleting ? t.deletePhoto : t.photoUploading}</AlertDescription></Alert>}
        {error && <Alert variant="destructive"><AlertDescription>{t[error]}</AlertDescription></Alert>}
        <div className="account-dialog-footer">
          {!deleting && hasAvatar && <Button className="mr-auto account-danger" variant="secondary" disabled={busy || preparing}
            onClick={() => { setError(undefined); setMode('delete'); }}>{t.deletePhoto}</Button>}
          <Button ref={cancel} variant="secondary" disabled={busy} onClick={() => {
            if (deleting) { setMode('edit'); setError(undefined); } else close();
          }}>{t.cancel}</Button>
          <Button className={deleting ? 'account-destructive-primary' : undefined}
            disabled={busy || preparing || (!deleting && !draft)} onClick={() => { void save(); }}>{deleting ? t.deletePhoto : busy ? t.photoUploading : error === 'photoError' ? t.photoRetry : t.savePhoto}</Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
