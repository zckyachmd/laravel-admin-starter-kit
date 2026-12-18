import { useDisplayTimeZone } from '@/lib/display-time-zone';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { accessRequestCopy, accessRequestDate } from '@/locales/access-requests';
import { readOwnAccessRequest, submitOwnAccessRequest, type OwnAccessRequest, type OwnRequestResponse, type TeamTarget } from '../api/access-requests-api';

import { TeamRequestPicker } from './team-request-picker';

type State =
  | { status: 'loading' | 'hidden' }
  | { status: 'error'; message: 'loadFailed' | 'submitFailed' }
  | { status: 'ready'; requests: OwnRequestResponse };

export function AccessRequestPanel({ locale, disabled, recheckAccess }: {
  locale: Locale; disabled: boolean; recheckAccess: () => void;
}) {
  const t = accessRequestCopy[locale];
  const id = useId();
  const request = useRef<AbortController>(null);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [selected, setSelected] = useState<TeamTarget[]>([]);
  const [teamPickerOpen, setTeamPickerOpen] = useState(false);
  const [formError, setFormError] = useState<'pendingConflict' | 'unavailableTeams'>();
  const records = state.status === 'ready' ? state.requests : undefined;
  const teamMode = records?.can_request_team === true;
  const accessConfigured = records?.request_eligibility === undefined || records.request_eligibility === 'eligible';
  const instanceAvailable = accessConfigured && !!records && records.can_request_instance !== false && records.data?.status !== 'pending';
  const [pickerRevision, setPickerRevision] = useState(0);
  const canSubmit = accessConfigured && ((selected.length > 0 && teamMode && !selected.some((team) => team.has_pending_request))
    || (selected.length === 0 && instanceAvailable));
  const [retry, setRetry] = useState(0);
  const retryAction = useRef(recheckAccess);
  useEffect(() => { retryAction.current = recheckAccess; }, [recheckAccess]);

  useEffect(() => {
    const controller = new AbortController();
    readOwnAccessRequest(controller.signal).then((record) => {
      if (controller.signal.aborted) return;
      if (!record.can_request_team) {
        setSelected([]);
        setTeamPickerOpen(false);
      }
      setState({ status: 'ready', requests: record });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && [401, 403, 404].includes(error.status)) {
        setState({ status: 'hidden' });
        if (retry > 0 && error.status !== 404) retryAction.current();
      } else setState({ status: 'error', message: 'loadFailed' });
    });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => () => request.current?.abort(), []);

  function refresh() {
    if (disabled || request.current || state.status === 'loading') return;
    setState({ status: 'loading' });
    setRetry((value) => value + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = reason.trim();
    if (disabled || request.current || !value || value.length > 500 || !canSubmit) return;

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFormError(undefined);
    try {
      const submitted = await submitOwnAccessRequest(value, controller.signal, selected.map((team) => team.id));
      if (controller.signal.aborted) return;
      setReason('');
      setSelected([]);
      setPickerRevision((value) => value + 1);
      setState((current) => {
        if (current.status !== 'ready') return current;
        const byTeam = new Map(current.requests.team_requests?.map((item) => [item.team_id, item]));
        submitted.team_requests?.forEach((item) => byTeam.set(item.team_id, item));
        return { status: 'ready', requests: {
          ...current.requests,
          data: submitted.data ?? current.requests.data,
          ...(current.requests.team_requests ? { team_requests: [...byTeam.values()] } : {}),
        } };
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 409) {
        setSelected([]);
        if (!teamMode) setReason('');
        if (teamMode) {
          setFormError('pendingConflict');
          setPickerRevision((value) => value + 1);
        }
        setRetry((current) => current + 1);
      } else if (status === 422 && teamMode && selected.length > 0) {
        setFormError('unavailableTeams');
      } else if (status === 401 || status === 403 || status === 404) {
        setState({ status: 'hidden' });
        if (status !== 404) retryAction.current();
      } else {
        setState({ status: 'error', message: 'submitFailed' });
      }
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  if (state.status === 'hidden' || state.status === 'loading') return null;
  return (
    <section className="mt-5 grid gap-3" aria-labelledby={id} aria-busy={busy}>
      <h2 id={id} className="font-semibold">{t.title}</h2>
      {state.status === 'error' && <Alert variant="destructive"><AlertDescription>{t[state.message]}</AlertDescription></Alert>}
      {records?.request_eligibility === 'waiting_for_role' && <Alert role="status">
        <AlertTitle>{t.waitingForRole}</AlertTitle><AlertDescription>{t.waitingForRoleHelp}</AlertDescription>
      </Alert>}
      {records?.request_eligibility === 'already_assigned' && <Alert role="status">
        <AlertTitle>{t.alreadyAssigned}</AlertTitle><AlertDescription>{t.alreadyAssignedHelp}</AlertDescription>
      </Alert>}
      {formError && <Alert variant="destructive"><AlertDescription>{t[formError]}</AlertDescription></Alert>}
      {records?.data && <RequestStatus record={records.data} label={teamMode ? t.generalScope : undefined} locale={locale} />}
      {records?.team_requests?.map((item) => <RequestStatus key={item.team_id} record={item} label={item.team_name} locale={locale} />)}
      {records && accessConfigured && (instanceAvailable || teamMode) && (
        <form method="post" className="grid gap-3" onSubmit={(event) => void submit(event)}>
          <p id={id + '-notes'}>{t.explanation}</p>
          {teamMode && <fieldset className="grid gap-2 rounded-lg border p-3" disabled={disabled || busy}>
            <legend className="px-1 font-semibold">{instanceAvailable ? t.teamScope : t.teamOnlyScope}</legend>
            <p className="text-sm">{t.teamHelp}</p>
            {!teamPickerOpen
              ? <Button variant="secondary" onClick={() => setTeamPickerOpen(true)}>{t.chooseTeams}</Button>
              : <TeamRequestPicker locale={locale} selected={selected} update={setSelected} revision={pickerRevision} disabled={disabled || busy} />}
            {selected.length === 0 && <p className="text-sm">{instanceAvailable ? t.noSelection : t.selectAtLeastOne}</p>}
          </fieldset>}
          <Field>
            <FieldLabel htmlFor={id + '-reason'}>{t.reason}</FieldLabel>
            <textarea id={id + '-reason'} className="ui-input" rows={3} maxLength={500} required disabled={disabled || busy}
              value={reason} onChange={(event) => setReason(event.target.value)} aria-describedby={id + '-reason-help'} />
            <p className="text-xs font-normal" id={id + '-reason-help'}>{t.reasonHelp}</p>
          </Field>
          <Button type="submit" disabled={disabled || busy || !reason.trim() || !canSubmit} className="w-full">{busy ? t.sending : t.send}</Button>
        </form>
      )}
      <Button type="button" variant="secondary" disabled={disabled || busy} onClick={refresh}>{t.refresh}</Button>
    </section>
  );
}


function RequestStatus({ record, label, locale }: { record: OwnAccessRequest; label?: string; locale: Locale }) {
  const timeZone = useDisplayTimeZone();
  const t = accessRequestCopy[locale];
  return <Alert role="status">
    <AlertTitle>{label ? `${label}: ${t[record.status]}` : t[record.status]}</AlertTitle>
    <AlertDescription>
      <p>{t.requestedAt}: <time dateTime={record.requested_at}>{accessRequestDate(locale, record.requested_at, timeZone)}</time></p>
      {record.resolved_at && <p>{t.resolvedAt}: <time dateTime={record.resolved_at}>{accessRequestDate(locale, record.resolved_at, timeZone)}</time></p>}
      {record.status === 'resolved' && <p>{t.canReapply}</p>}
    </AlertDescription>
  </Alert>;
}
