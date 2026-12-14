import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { IdentityError } from '../auth/auth-api';
import type { AuthLocale } from '../auth/auth-copy';
import { applyUserImport, previewUserImport, UserImportFileError, type ImportOutcome, type PreviewRow } from './user-import-preview-api';

const copy = {
  en: {
    title: 'Preview user CSV', close: 'Close preview', file: 'CSV file', submit: 'Validate file',
    help: 'Use a UTF-8 CSV (up to 256 KiB) with name,email as the first line. This preview does not change any account.',
    checking: 'Checking the file…', empty: 'There are no data rows.', line: 'Line', name: 'Name', email: 'Email',
    finding: 'Validation', ready: 'Valid format', required: 'Choose a CSV file.',
    tooBig: 'The CSV file must be at most 256 KiB.', failed: 'The CSV could not be previewed. Try again.',
    csrf: 'The session could not validate this request. Reload the page and try again.',
    summary: (valid: number, invalid: number) => `${valid} valid · ${invalid} need correction`,
    invalid_row: 'Expected a name and email in two columns.',
    invalid_name: 'Enter a name no longer than 255 characters.',
    invalid_email: 'Enter a valid email address.',
    duplicate_email: 'This email appears on multiple lines.',
    registered_email: 'Email is already registered.',
    confirm: 'I confirm that this file may create inactive Members. Registered emails will be skipped. No messages will be sent.',
    apply: 'Create new Members', applying: 'Creating new Members…',
    candidateLimit: 'Split the CSV into files with at most 25 valid candidates each.',
    applyFailed: 'The import result could not be confirmed. You can retry this file. Registered emails will be skipped.',
    throttled: 'Too many import attempts. Wait a minute and try again.',
    results: 'Import results', created: 'Created', skipped: 'Skipped', rejected: 'Rejected',
    outcome: (counts: ImportOutcome['counts'], batch: number) =>
      `Batch #${batch} · ${counts.created} created · ${counts.skipped} skipped · ${counts.rejected} rejected`,
  },
  id: {
    title: 'Pratinjau CSV pengguna', close: 'Tutup pratinjau', file: 'Berkas CSV', submit: 'Validasi berkas',
    help: 'Gunakan CSV UTF-8 (maksimal 256 KiB) dengan baris pertama name,email. Pratinjau ini tidak mengubah akun.',
    checking: 'Memeriksa berkas…', empty: 'Tidak ada baris data.', line: 'Baris', name: 'Nama', email: 'Email',
    finding: 'Validasi', ready: 'Format valid', required: 'Pilih berkas CSV.',
    tooBig: 'Ukuran berkas CSV maksimal 256 KiB.', failed: 'CSV tidak dapat dipratinjau. Coba lagi.',
    csrf: 'Permintaan tidak bisa divalidasi. Muat ulang halaman lalu coba lagi.',
    summary: (valid: number, invalid: number) => `${valid} valid · ${invalid} perlu diperbaiki`,
    invalid_row: 'Isi dua kolom: nama dan email.',
    invalid_name: 'Isi nama dengan maksimal 255 karakter.',
    invalid_email: 'Isi alamat email yang valid.',
    duplicate_email: 'Email ini muncul di beberapa baris.',
    registered_email: 'Email sudah terdaftar.',
    confirm: 'Saya mengonfirmasi bahwa berkas ini boleh membuat Anggota nonaktif. Email yang sudah terdaftar akan dilewati. Tidak ada pesan yang dikirim.',
    apply: 'Buat Anggota baru', applying: 'Membuat Anggota baru…',
    candidateLimit: 'Bagi CSV menjadi beberapa berkas dengan maksimal 25 kandidat valid per berkas.',
    applyFailed: 'Hasil impor belum dapat dipastikan. Anda dapat mencoba lagi. Email yang sudah terdaftar akan dilewati.',
    throttled: 'Terlalu banyak percobaan impor. Tunggu satu menit lalu coba lagi.',
    results: 'Hasil impor', created: 'Dibuat', skipped: 'Dilewati', rejected: 'Ditolak',
    outcome: (counts: ImportOutcome['counts'], batch: number) =>
      `Batch #${batch} · ${counts.created} dibuat · ${counts.skipped} dilewati · ${counts.rejected} ditolak`,
  },
};

export function UserImportPreview({ locale, expireSession, onApplied }: {
  locale: AuthLocale; expireSession: () => void; onApplied: () => void;
}) {
  const t = copy[locale];
  const previewId = useId();
  const upload = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [applying, setApplying] = useState(false);

  useLayoutEffect(() => { if (open) upload.current?.focus(); }, [open]);

  return (
    <div className="mt-4">
      <button type="button" className="portal-secondary" aria-expanded={open} aria-controls={previewId}
        disabled={applying} onClick={() => setOpen(!open)}>{open ? t.close : t.title}</button>
      <div id={previewId} hidden={!open}>
        {open && <ImportPreviewForm locale={locale} expireSession={expireSession} inputRef={upload}
          applying={applying} setApplying={setApplying} onApplied={onApplied} />}
      </div>
    </div>
  );
}

function ImportPreviewForm({ locale, expireSession, inputRef, applying, setApplying, onApplied }: {
  locale: AuthLocale; expireSession: () => void; inputRef: React.Ref<HTMLInputElement>;
  applying: boolean; setApplying: (applying: boolean) => void; onApplied: () => void;
}) {
  const t = copy[locale];
  const fileHelp = useId();
  const request = useRef<AbortController | undefined>(undefined);
  const [preview, setPreview] = useState<{ file: File; rows: PreviewRow[] }>();
  const [outcome, setOutcome] = useState<ImportOutcome>();
  const [confirmed, setConfirmed] = useState(false);
  const rows = preview?.rows;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const valid = rows?.filter((row) => row.data !== null).length ?? 0;

  useLayoutEffect(() => () => request.current?.abort(), []);

  async function validateFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const file = new FormData(event.currentTarget).get('file');
    clearResults();
    if (!(file instanceof File) || !file.name) { setError(t.required); return; }
    if (file.size > 256 * 1024) { setError(t.tooBig); return; }

    const controller = new AbortController();
    request.current = controller;
    setError(undefined);
    setPending(true);
    try {
      const result = await previewUserImport(file, controller.signal);
      if (!controller.signal.aborted) setPreview({ file, rows: result });
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (cause instanceof IdentityError && cause.status === 401) expireSession();
      else setError(cause instanceof UserImportFileError ? cause.message :
        cause instanceof IdentityError && cause.status === 419 ? t.csrf : t.failed);
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function clearResults() {
    setPreview(undefined);
    setOutcome(undefined);
    setConfirmed(false);
  }

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || !preview || !confirmed || valid === 0 || valid > 25) return;

    const controller = new AbortController();
    request.current = controller;
    setApplying(true);
    setConfirmed(false);
    setError(undefined);
    try {
      const result = await applyUserImport(preview.file, controller.signal);
      if (controller.signal.aborted) return;
      setPreview(undefined);
      setOutcome(result);
      onApplied();
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof IdentityError ? cause.status : undefined;
      if (status === 401) expireSession();
      else setError(cause instanceof UserImportFileError ? cause.message :
        status === 419 ? t.csrf : status === 429 ? t.throttled : t.applyFailed);
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setApplying(false);
    }
  }

  return (
    <section className="portal-panel mt-4" aria-label={t.title}>
      <form onSubmit={(event) => void validateFile(event)} className="flex flex-wrap items-end gap-3">
        <label className="portal-field min-w-0 flex-1 basis-56">
          <span>{t.file}</span>
          <input className="portal-input w-full" type="file" name="file" accept=".csv,text/csv" required
            aria-describedby={fileHelp} aria-invalid={!!error} ref={inputRef} disabled={pending || applying}
            onChange={() => { setError(undefined); clearResults(); }} />
        </label>
        <button type="submit" className="portal-button" disabled={pending || applying}>{t.submit}</button>
      </form>
      <p id={fileHelp} className="mt-2 text-sm text-[var(--muted)]">{t.help}</p>
      {error && <p className="portal-error mt-2" role="alert">{error}</p>}
      <p className="mt-2" role="status">{applying ? t.applying : pending ? t.checking :
        outcome ? t.outcome(outcome.counts, outcome.batch_id) : rows ? (rows.length ? t.summary(valid, rows.length - valid) : t.empty) : ''}</p>
      {outcome && (
        <div className="mt-3 max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={t.results}>
          <table className="w-full text-left">
            <thead><tr><th scope="col" className="w-16">{t.line}</th><th scope="col">{t.results}</th></tr></thead>
            <tbody>{outcome.data.map((row) => (
              <tr key={row.line} className="border-t border-[var(--line)] align-top">
                <th scope="row" className="py-2 pr-2">{row.line}</th>
                <td className="py-2">{t[row.status]}{row.reasons.map((code) => <div key={code}>{t[code]}</div>)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!!rows?.length && (
        <div className="mt-3 max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={t.title}>
          <table className="min-w-[30rem] w-full table-fixed text-left" aria-label={t.title}>
            <thead><tr><th scope="col" className="w-16">{t.line}</th><th scope="col">{t.name}</th>
              <th scope="col">{t.email}</th><th scope="col">{t.finding}</th></tr></thead>
            <tbody>{rows.map((row) => (
              <tr key={row.line} className="border-t border-[var(--line)] align-top">
                <th scope="row" className="py-2 pr-2">{row.line}</th>
                <td className="break-words py-2 pr-2">{row.data?.name ?? '–'}</td>
                <td className="break-words py-2 pr-2">{row.data?.email ?? '–'}</td>
                <td className="py-2">{row.errors.length ? row.errors.map((code) => <div key={code}>{t[code]}</div>) : t.ready}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {valid > 25 && <p className="mt-3">{t.candidateLimit}</p>}
      {valid > 0 && valid <= 25 && (
        <form className="mt-4 flex flex-wrap items-center gap-3" onSubmit={(event) => void apply(event)}>
          <label className="flex items-center gap-2">
            <input type="checkbox" required checked={confirmed} disabled={applying}
              onChange={(event) => setConfirmed(event.currentTarget.checked)} />
            <span>{t.confirm}</span>
          </label>
          <button type="submit" className="portal-button" disabled={!confirmed || applying}>{t.apply}</button>
        </form>
      )}
    </section>
  );
}
