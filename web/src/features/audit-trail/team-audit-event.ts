import type { Locale } from '@/locales';
import { auditEventLabel, auditFieldLabel, auditTrailCopy } from '@/locales/audit-trail';
import { teamAuditHistoryCopy as en } from '@/locales/en/team-audit-history';
import { teamAuditHistoryCopy as id } from '@/locales/id/team-audit-history';
import type { AuditPage } from './audit-trail-api';

export const teamAuditCopy = { en, id };

export function teamAuditEvent(row: AuditPage['data'][number], locale: Locale, teamName?: string) {
  const t = auditTrailCopy[locale];
  const ui = teamAuditCopy[locale];
  const value = (input: boolean | number | null): string =>
    typeof input === 'boolean' ? input ? t.yes : t.no
      : typeof input === 'number' ? new Intl.NumberFormat(locale).format(input) : ui.noPreviousValue;
  const field = 'field' in row ? auditFieldLabel(row.field, locale) : undefined;
  const changes = 'before' in row && field ? [{ label: field, before: value(row.before), after: value(row.after) }] : [];
  const outcomes = [
    ...('assigned' in row ? [row.assigned ? t.assigned : t.unassigned] : []),
    ...('name_changed' in row && row.name_changed ? [ui.roleNameChanged] : []),
    ...('permissions_changed' in row && row.permissions_changed ? [ui.rolePermissionsChanged] : []),
  ];
  return {
    title: auditEventLabel(row.event, locale) ?? t.unknown,
    facts: [
      { label: ui.module, value: ui.teams },
      ...(teamName?.trim() ? [{ label: ui.where, value: teamName }] : []),
      ...('actor_id' in row && row.actor_id ? [{ label: t.actor, value: row.actor_id }] : []),
      ...('subject_user_id' in row && row.subject_user_id ? [{ label: t.subject, value: row.subject_user_id }] : []),
      ...('role_id' in row ? [{ label: t.role, value: value(row.role_id) }] : []),
      ...('access_request_id' in row ? [{ label: t.request, value: value(row.access_request_id) }] : []),
      ...('issuer_scope' in row ? [{ label: ui.issuer, value: row.issuer_scope === 'instance' ? ui.app : ui.team }] : []),
    ],
    changes,
    outcomes,
  };
}
