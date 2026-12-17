import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { components } from '@/lib/api/generated/v1';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';

type Approval = components['schemas']['UserFactorRecoveryApproval'];
const copy = {
  en: { title: 'Sign-in recovery requests', description: 'Only approve a request you expected. Approval does not remove a method until your administrator completes the request.', passkeys: 'Remove all passkeys', totp: 'Remove the authenticator and backup codes', approved: 'Approved; waiting for your administrator', review: 'Review approval', cancel: 'Cancel', password: 'Current password', code: 'Authenticator code', confirm: 'Approve with authenticator', passkey: 'Approve with a passkey', unsupported: 'A supported browser with your registered passkey is required.', failed: 'Could not approve this request. Check your proof or reload the requests.', reload: 'Reload requests', empty: 'No outstanding requests.' },
  id: { title: 'Permintaan pemulihan akses masuk', description: 'Setujui hanya permintaan yang kamu kenali. Metode masuk belum dihapus sampai administrator menyelesaikan permintaan ini.', passkeys: 'Hapus semua passkey', totp: 'Hapus autentikator dan kode cadangan', approved: 'Disetujui; menunggu administrator', review: 'Tinjau persetujuan', cancel: 'Batal', password: 'Kata sandi saat ini', code: 'Kode autentikator', confirm: 'Setujui dengan autentikator', passkey: 'Setujui dengan passkey', unsupported: 'Diperlukan browser yang mendukung passkey terdaftar milikmu.', failed: 'Permintaan belum bisa disetujui. Periksa verifikasi atau muat ulang permintaan.', reload: 'Muat ulang permintaan', empty: 'Tidak ada permintaan aktif.' },
} as const;

function passkeySupported() {
  return window.isSecureContext && typeof PublicKeyCredential !== 'undefined'
    && typeof PublicKeyCredential.parseRequestOptionsFromJSON === 'function'
    && typeof PublicKeyCredential.prototype.toJSON === 'function' && typeof navigator.credentials?.get === 'function';
}

export function FactorRecoveryPanel({ accountId, locale, disabled, expireSession }: {
  accountId: number; locale: Locale; disabled: boolean; expireSession: () => void;
}) {
  const t = copy[locale];
  const [rows, setRows] = useState<Approval[]>();
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const write = useRef<AbortController>(null);
  useEffect(() => {
    const controller = new AbortController();
    void api.GET('/api/v1/account/factor-recovery', { signal: controller.signal }).then(({ response, data }) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) expireSession();
      setRows(response.status === 200 && Array.isArray(data?.data) ? data.data : undefined);
    }).catch(() => {});
    return () => controller.abort();
  }, [accountId, revision, expireSession]);
  useEffect(() => () => write.current?.abort(), []);

  async function approve(row: Approval, proof?: { password: string; totp_code: string }) {
    if (disabled || row.approved || selected !== row.id || write.current) return;
    const controller = new AbortController();
    const signal = controller.signal;
    write.current = controller;
    setPending(true);
    setFailed(false);
    async function params() {
      const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(accountId) };
      signal.throwIfAborted();
      return { path: { approval: row.id }, header };
    }
    try {
      let response: Response;
      if (row.factor === 'passkeys' && proof) {
        ({ response } = await api.POST('/api/v1/account/factor-recovery/{approval}/approve-totp', { params: await params(), body: proof, signal }));
      } else if (row.factor === 'totp' && !proof && passkeySupported()) {
        const options = await api.POST('/api/v1/account/factor-recovery/{approval}/passkey-options', { params: await params(), body: {}, signal });
        if (options.response.status !== 200) throw new ApiHttpError(options.response.status);
        if (!options.data?.options) throw new InvalidApiResponse();
        const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options.data.options as unknown as PublicKeyCredentialRequestOptionsJSON);
        if (publicKey.userVerification !== 'required') throw new InvalidApiResponse();
        const credential = await navigator.credentials.get({ publicKey, signal });
        if (!(credential instanceof PublicKeyCredential)) throw new InvalidApiResponse();
        ({ response } = await api.POST('/api/v1/account/factor-recovery/{approval}/approve-passkey', {
          params: await params(), body: { credential: credential.toJSON() }, signal,
        }));
      } else return;
      if (response.status !== 204) throw new ApiHttpError(response.status);
      if (!signal.aborted) {
        setRows((items) => items?.map((item) => item.id === row.id ? { ...item, approved: true } : item));
        setSelected(undefined);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expireSession();
      else setFailed(true);
    } finally {
      write.current = null;
      if (!signal.aborted) setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, row: Approval) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const proof = { password: String(data.get('password') ?? ''), totp_code: String(data.get('totp_code') ?? '') };
    event.currentTarget.reset();
    void approve(row, proof);
  }

  if (!rows) return null;
  return <section className="ui-panel" aria-label={t.title}>
    <h3>{t.title}</h3><p>{t.description}</p>
    {rows.length === 0 && <p>{t.empty}</p>}
    <Button variant="ghost" disabled={pending} onClick={() => { setFailed(false); setSelected(undefined); setRevision((value) => value + 1); }}>{t.reload}</Button>
    <ul>{rows.map((row) => <li key={row.id}>
      <strong>{t[row.factor]}</strong>
      {row.approved ? <p role="status">{t.approved}</p> : selected !== row.id
        ? <Button variant="secondary" disabled={disabled || pending} onClick={() => { setFailed(false); setSelected(row.id); }}>{t.review}</Button>
        : <>
          {row.factor === 'passkeys' ? <form onSubmit={(event) => submit(event, row)}>
            <label>{t.password}<input className="ui-input" type="password" name="password" autoComplete="current-password" maxLength={72} required /></label>
            <label>{t.code}<input className="ui-input" name="totp_code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></label>
            <Button type="submit" disabled={disabled || pending}>{t.confirm}</Button>
          </form> : passkeySupported()
            ? <Button disabled={disabled || pending} onClick={() => void approve(row)}>{t.passkey}</Button> : <p>{t.unsupported}</p>}
          <Button variant="ghost" disabled={pending} onClick={() => { setSelected(undefined); setFailed(false); }}>{t.cancel}</Button>
          {failed && <p role="alert">{t.failed}</p>}
        </>}
    </li>)}</ul>
  </section>;
}
