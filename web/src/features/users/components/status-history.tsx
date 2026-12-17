import { ArrowRightIcon, ChevronRightIcon, CircleAlertIcon, HistoryIcon } from 'lucide-react';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiHttpError } from '@/lib/api/errors';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { directoryUi, statusHistoryCopy } from '@/locales/users';
import { listStatusHistory, statusReasons, type StatusHistoryPage } from '../api/users-api';
import './status-history.css';

export { statusHistoryLabel } from '@/locales/users';

const detailsCopy = {
  en: { title: 'Status change details', close: 'Close status change details', from: 'From', to: 'To',
    unavailable: 'Not recorded', load: 'Load more', end: 'End of history' },
  id: { title: 'Detail perubahan status', close: 'Tutup detail perubahan status', from: 'Dari', to: 'Menjadi',
    unavailable: 'Tidak tercatat', load: 'Muat lainnya', end: 'Akhir riwayat' },
};

type Entry = StatusHistoryPage['data'][number];
type State = {
  entries: Entry[];
  meta?: StatusHistoryPage['meta'];
  pending: boolean;
  failed?: 'failed' | 'forbidden' | 'missing';
};
type Props = { id: string; user: { id: number; name: string }; locale: Locale; expireSession: () => void; onDetailOpenChange?: (open: boolean) => void };

export function StatusHistory(props: Props) {
  return <History key={props.user.id} {...props} />;
}

function History({ id, user, locale, expireSession, onDetailOpenChange }: Props) {
  const copy = statusHistoryCopy[locale];
  const ui = directoryUi[locale];
  const t = detailsCopy[locale];
  const [state, setState] = useState<State>({ entries: [], pending: true });
  const [selected, setSelected] = useState<Entry>();
  const request = useRef<AbortController | null>(null);
  const section = useRef<HTMLElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const userId = user.id;

  const load = useCallback((page: number) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState((previous) => ({ ...previous, pending: true, failed: undefined }));
    void listStatusHistory(userId, page, controller.signal).then(({ data, meta }) => {
      if (controller.signal.aborted) return;
      setState((previous) => {
        const seen = new Set(previous.entries.map((entry) => entry.id));
        const entries = [...previous.entries];
        for (const entry of data) {
          if (seen.has(entry.id)) continue;
          seen.add(entry.id);
          entries.push(entry);
        }
        return { entries, meta, pending: false };
      });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expireSession();
      if (status === 401 || status === 403 || status === 404) {
        setState({ entries: [], pending: false, failed: status === 404 ? 'missing' : 'forbidden' });
        setSelected(undefined);
        onDetailOpenChange?.(false);
      } else setState((previous) => ({ ...previous, pending: false, failed: 'failed' }));
    }).finally(() => {
      if (request.current === controller) request.current = null;
    });
  }, [userId, expireSession, onDetailOpenChange]);
  const loadInitial = useEffectEvent(() => load(1));
  const releaseDetail = useEffectEvent(() => onDetailOpenChange?.(false));

  useEffect(() => {
    loadInitial();
    return () => {
      request.current?.abort();
      request.current = null;
      releaseDetail();
    };
  }, []);

  const next = state.meta && state.meta.current_page < state.meta.last_page ? state.meta.current_page + 1 : undefined;
  useEffect(() => {
    const scrollBody = section.current?.closest<HTMLElement>('[data-dialog-scroll-body]');
    if (!scrollBody || !next || state.pending || state.failed || selected) return;
    const body = scrollBody;
    const page = next;
    let previous = body.scrollTop;
    function onScroll() {
      const current = body.scrollTop;
      const movingDown = current > previous;
      previous = current;
      const end = footer.current;
      if (movingDown && end && end.getBoundingClientRect().top <= body.getBoundingClientRect().bottom + 64) {
        load(page);
      }
    }
    scrollBody.addEventListener('scroll', onScroll, { passive: true });
    return () => scrollBody.removeEventListener('scroll', onScroll);
  }, [next, selected, state.pending, state.failed, load]);

  const date = new Intl.DateTimeFormat(locale, {
    timeZone: useDisplayTimeZone(), year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
  const label = (disabled: boolean) => disabled ? copy.inactive : copy.active;
  const reason = statusReasons.find((reason) => reason === selected?.reason);
  const completed = Boolean(state.meta && !next && state.entries.length);
  const initial = !state.meta && state.pending;

  return <section id={id} className="users-history status-history" ref={section} aria-busy={state.pending}>
    {initial && <div className="users-history-skeleton" aria-hidden="true"><Skeleton /><Skeleton /></div>}
    {state.entries.length > 0 && <ol className="status-history-list">
      {state.entries.map((entry) => <li key={entry.id}>
        <button type="button" className="status-history-item" onClick={(event) => {
          opener.current = event.currentTarget;
          setSelected(entry);
          onDetailOpenChange?.(true);
        }} aria-haspopup="dialog">
          <HistoryIcon className="status-history-icon" size={18} aria-hidden="true" />
          <span>
            <strong>{label(entry.old_is_disabled)} <ArrowRightIcon size={14} aria-hidden="true" /> {label(entry.new_is_disabled)}</strong>
            <small><time dateTime={entry.occurred_at}>{date.format(new Date(entry.occurred_at))}</time> · {entry.actor_name ?? copy.unknownActor}</small>
          </span>
          <ChevronRightIcon size={17} aria-hidden="true" className="status-history-chevron" />
        </button>
      </li>)}
    </ol>}
    <div className="status-history-footer" ref={footer}>
      <p role="status" className={initial || (!state.pending && !completed && !(state.meta && !state.entries.length)) ? 'sr-only' : 'ui-muted'}>
        {state.pending ? copy.loading : completed ? t.end : state.meta && !state.entries.length ? copy.empty : ''}
      </p>
      {state.failed && <Alert variant="destructive"><CircleAlertIcon aria-hidden="true" />
        <AlertDescription>{state.failed === 'forbidden' ? authCopy[locale].forbidden : copy[state.failed]}</AlertDescription>
      </Alert>}
      {state.failed === 'failed'
        ? <Button key="retry" variant="secondary" onClick={() => load(next ?? 1)}>{copy.retry}</Button>
        : next && <Button key="more" variant="ghost" disabled={state.pending} onClick={() => load(next)}>{t.load}</Button>}
    </div>
    <Dialog open={Boolean(selected)} onOpenChange={(open) => {
      if (!open) {
        setSelected(undefined);
        onDetailOpenChange?.(false);
      }
    }}>
      {selected && <DialogContent className="status-history-dialog" placement="responsive" onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
      }}>
        <DialogHeader title={t.title} closeLabel={t.close} />
        <div className="status-history-dialog-body" data-dialog-scroll-body="">
          <DialogDescription className="ui-muted"><time dateTime={selected.occurred_at}>{date.format(new Date(selected.occurred_at))}</time> · {selected.actor_name ?? copy.unknownActor}</DialogDescription>
          <dl className="status-history-reason">
            <div><dt>{ui.reasonCategory}</dt><dd>{reason ? ui.reasons[reason] : t.unavailable}</dd></div>
            <div><dt>{ui.reasonDetail}</dt><dd>{selected.reason_detail?.trim() || t.unavailable}</dd></div>
          </dl>
          <dl className="status-history-transition">
            <div><dt>{t.from}</dt><dd>{label(selected.old_is_disabled)}</dd></div>
            <div><dt>{t.to}</dt><dd>{label(selected.new_is_disabled)}</dd></div>
          </dl>
        </div>
      </DialogContent>}
    </Dialog>
  </section>;
}
