import { FileTextIcon, MoreHorizontalIcon, XCircleIcon, RefreshCwIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { DataTable } from '@/components/data-table';
import { TeamSectionHeading } from '../components/team-detail-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';
import type { operations } from '@/lib/api/generated/v1';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { TeamAdmission } from '../components/team-admission';
import './team-invitations.css';

type InvitationPage = operations['listTeamInvitations']['responses'][200]['content']['application/json'];
type Invitation = InvitationPage['data'][number];
type Filter = Invitation['status'] | 'all';
type Selection = { invitation: Invitation; mode: 'details' | 'revoke'; opener: HTMLElement | null };

const copy = {
  en: {
    title: 'Invitations', description: 'Review invitations issued for this team.',
    all: 'All statuses', pending: 'Pending', accepted: 'Accepted', declined: 'Declined', expired: 'Expired', revoked: 'Revoked',
    status: 'Status', recipient: 'Recipient', hidden: 'Not disclosed', issuer: 'Invited by', team: 'Team',
    issued: 'Invited on', expires: 'Expires', actions: 'Actions', details: 'Invitation details', revoke: 'Revoke invitation',
    previous: 'Previous', next: 'Next', empty: 'No invitations match this filter.', checking: 'Loading invitations…',
    refresh: 'Refresh', close: 'Close', cancel: 'Cancel', unknown: 'Unavailable', required: 'Reason (required)', reason: 'Reason',
    impact: 'The invitation link stops working immediately. Active memberships are not changed.',
    saved: 'Invitation revoked.', failed: 'Could not save the change. Try again.',
    unavailable: 'Invitations cannot be reviewed for this team.', conflict: 'The invitation changed. The list has been refreshed.',
    revokedOn: 'Revoked on', revokedBy: 'Revoked by',
  },
  id: {
    title: 'Undangan', description: 'Tinjau undangan yang dibuat untuk tim ini.',
    all: 'Semua status', pending: 'Menunggu', accepted: 'Diterima', declined: 'Ditolak', expired: 'Kedaluwarsa', revoked: 'Dicabut',
    status: 'Status', recipient: 'Penerima', hidden: 'Tidak ditampilkan', issuer: 'Pengundang', team: 'Tim',
    issued: 'Waktu diundang', expires: 'Berlaku hingga', actions: 'Aksi', details: 'Detail undangan', revoke: 'Cabut undangan',
    previous: 'Sebelumnya', next: 'Berikutnya', empty: 'Tidak ada undangan yang cocok dengan filter ini.', checking: 'Memuat undangan…',
    refresh: 'Muat ulang', close: 'Tutup', cancel: 'Batal', unknown: 'Tidak tersedia', required: 'Alasan (wajib)', reason: 'Alasan',
    impact: 'Tautan undangan langsung tidak berlaku. Keanggotaan yang sudah aktif tidak berubah.',
    saved: 'Undangan dicabut.', failed: 'Perubahan tidak bisa disimpan. Coba lagi.',
    unavailable: 'Undangan di tim ini tidak bisa ditinjau.', conflict: 'Undangan sudah berubah. Daftar telah dimuat ulang.',
    revokedOn: 'Waktu dicabut', revokedBy: 'Dicabut oleh',
  },
} as const;

function InvitationMenu({ invitation, t, choose }: { invitation: Invitation; t: typeof copy[Locale]; choose: (selection: Selection) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  function open(mode: Selection['mode']) {
    openingDialog.current = true;
    choose({ invitation, mode, opener: trigger.current });
  }

  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="ghost" className="team-invitation-menu-trigger"
      ref={trigger} aria-label={`${t.actions}: ${invitation.recipient_name ?? t.hidden}`}>
      <MoreHorizontalIcon size={18} aria-hidden="true"/>
    </Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
      if (openingDialog.current) { event.preventDefault(); openingDialog.current = false; }
    }}>
      <DropdownMenuItem onSelect={() => open('details')}><FileTextIcon size={16} aria-hidden="true"/>{t.details}</DropdownMenuItem>
      {invitation.status === 'pending' && invitation.can_revoke && <>
        <DropdownMenuSeparator/>
        <DropdownMenuItem className="team-invitation-menu-danger" onSelect={() => open('revoke')}>
          <XCircleIcon size={16} aria-hidden="true"/>{t.revoke}
        </DropdownMenuItem>
      </>}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function TeamInvitationsPage({ accountId, locale, teamId, teamName, expireSession }: {
  accountId: string; locale: Locale; teamId: string; teamName?: string; expireSession: () => void;
}) {
  const t = copy[locale];
  const timeZone = useDisplayTimeZone();
  const expiry = useEffectEvent(expireSession);
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; page?: InvitationPage; error?: boolean }>();
  const [selected, setSelected] = useState<Selection>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const filterRef = useRef<HTMLSelectElement>(null);
  const mutation = useRef<AbortController>(null);
  const key = `${teamId}:${filter}:${page}:${attempt}`;
  const current = result?.key === key ? result : undefined;
  const rows = current?.page;
  const date = (value: string | null) => value
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(value)) : t.unknown;

  useEffect(() => {
    const controller = new AbortController();
    api.GET('/api/v1/teams/{team}/invitations', { signal: controller.signal, params: {
      path: { team: teamId }, query: { page, ...(filter === 'all' ? {} : { status: filter }) },
    } }).then(({ response, data }) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) expiry();
      if (response.ok && data && page > data.meta.last_page) {
        setPage(Math.max(1, data.meta.last_page));
      } else {
        setResult(response.ok && data ? { key, page: data } : { key, error: true });
      }
    }).catch(() => { if (!controller.signal.aborted) setResult({ key, error: true }); });
    return () => controller.abort();
  }, [filter, key, page, teamId]);
  useEffect(() => () => mutation.current?.abort(), [accountId, teamId]);

  function open(selection: Selection) {
    setSelected(selection); setReason(''); setError(false);
  }
  function close() {
    const opener = selected?.opener;
    setSelected(undefined); setReason(''); setError(false);
    requestAnimationFrame(() => (opener?.isConnected ? opener : filterRef.current)?.focus());
  }
  function refresh() { setAttempt((value) => value + 1); }

  async function revoke() {
    if (selected?.mode !== 'revoke' || !selected.invitation.can_revoke || !reason.trim() || mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    const { signal } = controller;
    setBusy(true); setError(false); setFeedback('');
    try {
      const headers = { ...await csrfHeaders(signal), 'X-Expected-Account': accountId };
      signal.throwIfAborted();
      const { response } = await api.POST('/api/v1/teams/{team}/invitations/{invitation}/revoke', {
        signal, body: { reason: reason.trim() }, params: { path: { team: teamId, invitation: selected.invitation.id }, header: headers },
      });
      if (signal.aborted) return;
      if (response.status === 401) expireSession();
      if (response.ok || [403, 404, 409].includes(response.status)) {
        close(); refresh();
        setFeedback(response.ok ? t.saved : response.status === 409 ? t.conflict : t.unavailable);
      } else setError(true);
    } catch {
      if (!signal.aborted) setError(true);
    } finally {
      if (!signal.aborted) { mutation.current = null; setBusy(false); }
    }
  }

  return <>
    <TeamSectionHeading title={t.title} description={t.description} actions={
      <TeamAdmission team={teamId} {...{ teamName, accountId, locale, expireSession }} inviteOnly
        onInvited={refresh} refreshMembers={refresh}/>
    }/>
    <section className="ui-panel team-invitations" aria-label={t.title} aria-busy={!current || busy}>
      <div className="team-invitations-toolbar">
        <label className="ui-field"><span>{t.status}</span>
          <select ref={filterRef} className="ui-input" value={filter} disabled={busy} onChange={(event) => {
            setFilter(event.target.value as Filter); setPage(1); setFeedback('');
          }}>
            {(['all', 'pending', 'accepted', 'declined', 'expired', 'revoked'] as const).map((status) =>
              <option key={status} value={status}>{t[status]}</option>)}
          </select>
        </label>
        <Button variant="secondary" disabled={busy || !current} onClick={refresh}><RefreshCwIcon size={16} aria-hidden="true"/>{t.refresh}</Button>
      </div>
      {!current && <p role="status" className="team-invitations-note">{t.checking}</p>}
      {feedback && <p role="status" className="team-invitations-note">{feedback}</p>}
      {current?.error && <p role="alert" className="team-invitations-note">{t.unavailable}</p>}
      {rows && rows.data.length === 0 && <p className="team-invitations-note">{t.empty}</p>}
      {!!rows?.data.length && <div className="team-invitations-table">
        <DataTable rows={rows.data} rowId={(row) => row.id} label={t.title} columns={[
          { id: 'recipient', label: t.recipient, scope: 'row', render: (row) => row.recipient_name ?? t.hidden },
          { id: 'issuer', label: t.issuer, hideOnCompact: true, render: (row) => row.issuer_name ?? t.unknown },
          { id: 'status', label: t.status, render: (row) => <Badge variant="outline">{t[row.status]}</Badge> },
          { id: 'expires', label: t.expires, hideOnCompact: true, render: (row) => date(row.expires_at) },
          { id: 'actions', label: <span className="sr-only">{t.actions}</span>, render: (row) => <InvitationMenu invitation={row} t={t} choose={open}/> },
        ]}/>
      </div>}
      {rows && rows.meta.last_page > 1 && <div className="team-invitations-toolbar">
        <Button variant="secondary" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>{t.previous}</Button>
        <span>{page} / {rows.meta.last_page}</span>
        <Button variant="secondary" disabled={busy || page >= rows.meta.last_page} onClick={() => setPage(page + 1)}>{t.next}</Button>
      </div>}
    </section>
    {selected && <Dialog open onOpenChange={(value) => { if (!value && !busy) close(); }}>
      <DialogContent size={selected.mode === 'revoke' ? 'compact' : 'proof'} className="team-invitation-dialog"
        onOpenAutoFocus={(event) => { if (selected.mode === 'revoke') { event.preventDefault(); cancel.current?.focus(); } }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => { if (selected.mode === 'revoke') event.preventDefault(); }}>
        <DialogHeader title={selected.mode === 'revoke' ? t.revoke : t.details} closeLabel={t.close}/>
        <div className="team-invitation-dialog-body">
          <DialogDescription>{selected.invitation.recipient_name ?? t.hidden}{teamName ? ` · ${teamName}` : ''}</DialogDescription>
          {selected.mode === 'details' ? <dl>
            <dt>{t.team}</dt><dd>{teamName ?? t.unknown}</dd>
            <dt>{t.status}</dt><dd><Badge variant="outline">{t[selected.invitation.status]}</Badge></dd>
            <dt>{t.issuer}</dt><dd>{selected.invitation.issuer_name ?? t.unknown}</dd>
            <dt>{t.issued}</dt><dd>{date(selected.invitation.issued_at)}</dd>
            <dt>{t.expires}</dt><dd>{date(selected.invitation.expires_at)}</dd>
            {selected.invitation.status === 'revoked' && <>
              <dt>{t.revokedOn}</dt><dd>{date(selected.invitation.revoked_at)}</dd>
              <dt>{t.revokedBy}</dt><dd>{selected.invitation.revoked_by_name ?? t.unknown}</dd>
              <dt>{t.reason}</dt><dd>{selected.invitation.revocation_reason ?? t.unknown}</dd>
            </>}
          </dl> : <form onSubmit={(event) => { event.preventDefault(); void revoke(); }}>
            <Alert variant="warning"><AlertDescription>{t.impact}</AlertDescription></Alert>
            <label className="ui-field"><span>{t.required}</span><textarea rows={3} className="ui-input"
              value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required disabled={busy}/></label>
            {error && <Alert variant="destructive"><AlertDescription>{t.failed}</AlertDescription></Alert>}
            <div className="team-invitation-dialog-actions">
              <Button ref={cancel} variant="secondary" onClick={close} disabled={busy}>{t.cancel}</Button>
              <Button type="submit" className="team-invitation-revoke" disabled={busy || !reason.trim()}>{t.revoke}</Button>
            </div>
          </form>}
        </div>
      </DialogContent>
    </Dialog>}
  </>;
}
