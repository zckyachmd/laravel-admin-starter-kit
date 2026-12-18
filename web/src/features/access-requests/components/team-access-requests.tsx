import { CheckIcon, FileTextIcon, MoreHorizontalIcon, XIcon, RefreshCwIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DataTable } from '@/components/data-table';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ApiHttpError } from '@/lib/api/errors';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { accessRequestCopy, accessRequestDate } from '@/locales/access-requests';
import {
  decideTeamAccessRequest, readTeamAccessRequests,
  type AccessRequestStatus, type TeamAccessRequestPage, type TeamRequestDecision,
} from '../api/access-requests-api';
import './team-access-requests.css';

const copy = {
  en: {
    applicant: 'Applicant', reason: 'Request reason', status: 'Status', actions: 'Actions', details: 'Request details',
    approve: 'Approve', reject: 'Reject', approved: 'Approved', rejected: 'Rejected', locked: 'You cannot review requests in this team.',
    rejection: 'Rejection reason', approveImpact: 'Adds this applicant to this team. No role or additional permissions are assigned.',
    rejectImpact: 'Closes this request without granting membership. The reason is recorded for reviewers.',
    password: 'Your password', code: 'Authenticator code', conflict: 'This request changed. The list has been refreshed.',
    invalid: 'Check your confirmation details and try again.',
  },
  id: {
    applicant: 'Pemohon', reason: 'Alasan permintaan', status: 'Status', actions: 'Aksi', details: 'Detail permintaan',
    approve: 'Setujui', reject: 'Tolak', approved: 'Disetujui', rejected: 'Ditolak', locked: 'Kamu tidak dapat meninjau permintaan di tim ini.',
    rejection: 'Alasan penolakan', approveImpact: 'Menambahkan pemohon sebagai anggota tim ini tanpa memberikan peran atau izin tambahan.',
    rejectImpact: 'Menutup permintaan tanpa menambah anggota. Alasan dicatat untuk peninjau.',
    password: 'Kata sandi kamu', code: 'Kode autentikator', conflict: 'Permintaan sudah berubah. Daftar telah dimuat ulang.',
    invalid: 'Periksa data konfirmasi lalu coba lagi.',
  },
};

type Row = TeamAccessRequestPage['data'][number];
type Mode = 'details' | TeamRequestDecision['decision'];
type Selection = { row: Row; mode: Mode; opener: HTMLElement | null };

function RequestMenu({ row, t, canApprove, choose }: {
  row: Row; t: typeof copy[Locale]; canApprove: boolean; choose: (value: Selection) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const openedDialog = useRef(false);
  function open(mode: Mode) {
    openedDialog.current = true;
    choose({ row, mode, opener: trigger.current });
  }
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button ref={trigger} variant="ghost" className="team-request-menu-trigger"
      aria-label={`${t.actions}: ${row.user.name}`}><MoreHorizontalIcon aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
      if (openedDialog.current) { event.preventDefault(); openedDialog.current = false; }
    }}>
      <DropdownMenuItem onSelect={() => open('details')}><FileTextIcon aria-hidden="true" />{t.details}</DropdownMenuItem>
      {row.status === 'pending' && <>
        {canApprove && <DropdownMenuItem onSelect={() => open('approved')}><CheckIcon aria-hidden="true" />{t.approve}</DropdownMenuItem>}
        <DropdownMenuItem data-destructive="true" onSelect={() => open('rejected')}><XIcon aria-hidden="true" />{t.reject}</DropdownMenuItem>
      </>}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function TeamAccessRequests({ accountId, locale, expireSession, teamId }: {
  accountId: string; locale: Locale; expireSession: () => void; teamId: string;
}) {
  const t = copy[locale];
  const labels = accessRequestCopy[locale];
  const timeZone = useDisplayTimeZone();
  const [status, setStatus] = useState<AccessRequestStatus>('pending');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; payload?: TeamAccessRequestPage; error?: number }>();
  const [selected, setSelected] = useState<Selection>();
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [dialogError, setDialogError] = useState('');
  const mutation = useRef<AbortController>(null);
  const filter = useRef<HTMLSelectElement>(null);
  const expiration = useRef(expireSession);
  useEffect(() => { expiration.current = expireSession; }, [expireSession]);
  useEffect(() => () => mutation.current?.abort(), [teamId, accountId]);
  const key = `${teamId}:${status}:${page}:${reload}`;
  const current = result?.key === key ? result : undefined;
  const state = current?.payload;
  useEffect(() => {
    const request = new AbortController();
    readTeamAccessRequests(teamId, status, page, request.signal).then((payload) => {
      if (request.signal.aborted) return;
      if (page > payload.meta.last_page) { setPage(Math.max(1, payload.meta.last_page)); return; }
      setResult({ key, payload });
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      const code = error instanceof ApiHttpError ? error.status : 500;
      if (code === 401) expiration.current();
      setResult({ key, error: code });
    });
    return () => request.abort();
  }, [key, page, status, teamId]);

  function choose(value: Selection) {
    setSelected(value); setReason(''); setPassword(''); setCode(''); setDialogError('');
  }
  function close() {
    const opener = selected?.opener;
    setSelected(undefined); setReason(''); setPassword(''); setCode('');
    requestAnimationFrame(() => (opener?.isConnected ? opener : filter.current)?.focus());
  }
  const requiresTotp = state?.meta.requires_totp === true;
  const canSubmit = Boolean(selected && selected.mode !== 'details' && password
    && (selected.mode !== 'rejected' || reason.trim()) && (!requiresTotp || /^[0-9]{6}$/.test(code)));
  async function submit() {
    if (!selected || selected.mode === 'details' || !canSubmit || mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setBusy(true); setDialogError(''); setFeedback('');
    try {
      await decideTeamAccessRequest(teamId, selected.row.id, accountId, {
        decision: selected.mode, password, ...(selected.mode === 'rejected' ? { reason: reason.trim() } : {}),
        ...(requiresTotp ? { totp_code: code } : {}),
      }, controller.signal);
      if (controller.signal.aborted) return;
      close(); setFeedback(labels.saved); setReload((value) => value + 1);
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = error instanceof ApiHttpError ? error.status : undefined;
      if (code === 401) expiration.current();
      if (code === 409 || code === 404 || code === 403) {
        close(); setFeedback(code === 409 ? t.conflict : t.locked); setReload((value) => value + 1);
      } else {
        setPassword(''); setCode('');
        setDialogError(code === 422 ? t.invalid : labels.resolveFailed);
      }
    } finally {
      if (!controller.signal.aborted) { mutation.current = null; setBusy(false); }
    }
  }
  const decisionStatus = (row: Row) => row.decision ? t[row.decision] : labels[row.status];
  const title = selected?.mode === 'approved' ? t.approve : selected?.mode === 'rejected' ? t.reject : t.details;

  return <section className="ui-panel team-requests" aria-label={labels.teamAdminTitle} aria-busy={!current || busy}>
    <div className="team-requests-toolbar">
      <label className="ui-field"><span>{labels.filter}</span>
        <select ref={filter} className="ui-input" value={status} disabled={busy} onChange={(event) => {
          setStatus(event.target.value === 'resolved' ? 'resolved' : 'pending'); setPage(1); setFeedback('');
        }}><option value="pending">{labels.pending}</option><option value="resolved">{labels.resolved}</option></select>
      </label>
      <Button variant="secondary" disabled={busy || !current} onClick={() => { setFeedback(''); setReload((value) => value + 1); }}><RefreshCwIcon size={16} aria-hidden="true"/>{labels.refresh}</Button>
    </div>
    {!current && <p className="team-requests-note" role="status">{labels.checking}</p>}
    {feedback && <p className="team-requests-note" role="status">{feedback}</p>}
    {current?.error && <p className="team-requests-note" role="alert">{[403, 404].includes(current.error) ? t.locked : labels.loadFailed}</p>}
    {state && (state.data.length === 0 ? <p className="team-requests-note">{status === 'pending' ? labels.emptyPending : labels.emptyResolved}</p> :
      <div className="team-requests-table"><DataTable rows={state.data} rowId={(row) => row.id} label={labels.teamAdminTitle} columns={[
        { id: 'applicant', label: t.applicant, scope: 'row', render: (row) => <><strong>{row.user.name}</strong><span className="ui-muted">{row.user.email}</span></> },
        { id: 'reason', label: t.reason, hideOnCompact: true, render: (row) => <span className="team-requests-truncate">{row.reason}</span> },
        { id: 'status', label: t.status, render: (row) => <Badge variant="outline">{decisionStatus(row)}</Badge> },
        { id: 'date', label: labels.requestedAt, hideOnCompact: true, render: (row) => <time dateTime={row.requested_at}>{accessRequestDate(locale, row.requested_at, timeZone)}</time> },
        { id: 'actions', label: <span className="sr-only">{t.actions}</span>, render: (row) => <RequestMenu {...{ row, t }} canApprove={state.meta.can_approve === true && row.user.email_verified === true} choose={choose} /> },
      ]} /></div>)}
    {state && state.meta.last_page > 1 && <div className="team-requests-pager">
      <Button variant="secondary" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>{labels.previous}</Button>
      <span>{labels.page} {page} / {state.meta.last_page}</span>
      <Button variant="secondary" disabled={busy || page >= state.meta.last_page} onClick={() => setPage(page + 1)}>{labels.next}</Button>
    </div>}
    {selected && <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
      <DialogContent className="team-request-dialog" placement="responsive" onCloseAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader title={title} closeLabel={labels.cancel} />
        <div className="team-request-dialog-body">
          <DialogDescription><strong>{selected.row.user.name}</strong><br />{selected.row.user.email}</DialogDescription>
          {selected.mode === 'details' ? <dl>
            <dt>{t.status}</dt><dd>{decisionStatus(selected.row)}</dd>
            <dt>{labels.requestedAt}</dt><dd>{accessRequestDate(locale, selected.row.requested_at, timeZone)}</dd>
            <dt>{t.reason}</dt><dd>{selected.row.reason}</dd>
            {selected.row.decision_reason && <><dt>{t.rejection}</dt><dd>{selected.row.decision_reason}</dd></>}
          </dl> : <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
            <p>{selected.mode === 'approved' ? t.approveImpact : t.rejectImpact}</p>
            {selected.mode === 'rejected' && <label className="ui-field"><span>{t.rejection} *</span>
              <textarea className="ui-input" value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} required disabled={busy} />
            </label>}
            <label className="ui-field"><span>{t.password}</span>
              <input className="ui-input" autoComplete="current-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={255} disabled={busy} />
            </label>
            {requiresTotp && <label className="ui-field"><span>{t.code}</span>
              <input className="ui-input" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required maxLength={6} disabled={busy} />
            </label>}
            {dialogError && <Alert variant="destructive"><AlertDescription>{dialogError}</AlertDescription></Alert>}
            <div className="team-request-dialog-actions">
              <Button variant="secondary" onClick={close} type="button" disabled={busy}>{labels.cancel}</Button>
              <Button type="submit" disabled={!canSubmit || busy} className={selected.mode === 'rejected' ? 'team-request-danger' : undefined}>{title}</Button>
            </div>
          </form>}
        </div>
      </DialogContent>
    </Dialog>}
  </section>;
}
