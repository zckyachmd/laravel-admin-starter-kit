import { useRouter } from '@tanstack/react-router';
import { ActivityIcon, ChevronRightIcon, UsersRoundIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { HistoryEventChanges, HistoryEventDialog } from '@/components/history-event-dialog';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { activityCopy } from '@/locales/activity';
import '@/features/users/components/status-history.css';
import type { ActivityRow, TeamActivityRow } from './use-activity-query';

const paths = { dashboard: '/dashboard', users: '/users', teams: '/teams', roles: '/roles', accessRequests: '/access-requests' } as const;

export const teamActivityCopy = {
  en: {
    title: 'Team activity', description: 'Recorded activity and module visits in this team.',
    teams: 'Teams', roles: 'Roles', accessRequests: 'Access requests', unknown: 'Not recorded',
    target: 'Affected member', page: 'Page', closeDetails: 'Close activity details', close: 'Close',
    changes: 'Changes', before: 'Before', after: 'After', member: 'Membership', assigned: 'Role assignment',
    is_disabled: 'Account status', active: 'Active', disabled: 'Disabled',
    inTeam: 'Member', outsideTeam: 'Not a member', roleAssigned: 'Assigned', roleUnassigned: 'Not assigned',
    previousOwner: 'Previous owner', newOwner: 'New owner',
    events: {
      team_ownership_transferred: 'Accepted ownership',
      team_member_added: 'Added a team member', team_member_removed: 'Removed a team member',
      team_invitation_issued: 'Sent a team invitation', team_invitation_accepted: 'Accepted a team invitation',
      team_role_assignment_changed: 'Changed a role assignment', team_role_created: 'Created a team role', team_role_updated: 'Updated a team role',
      'portal_access_request.resolved': 'Resolved an access request', 'portal_access_request.approved': 'Approved an access request',
      'portal_access_request.rejected': 'Rejected an access request',
    },
  },
  id: {
    title: 'Aktivitas tim', description: 'Aktivitas dan kunjungan modul yang tercatat di tim ini.',
    teams: 'Tim', roles: 'Peran', accessRequests: 'Permintaan akses', unknown: 'Tidak tercatat',
    target: 'Anggota terkait', page: 'Halaman', closeDetails: 'Tutup detail aktivitas', close: 'Tutup',
    changes: 'Perubahan', before: 'Sebelum', after: 'Sesudah', member: 'Keanggotaan', assigned: 'Penetapan peran',
    is_disabled: 'Status akun', active: 'Aktif', disabled: 'Nonaktif',
    inTeam: 'Anggota', outsideTeam: 'Bukan anggota', roleAssigned: 'Ditetapkan', roleUnassigned: 'Tidak ditetapkan',
    previousOwner: 'Pemilik sebelumnya', newOwner: 'Pemilik baru',
    events: {
      team_ownership_transferred: 'Menerima kepemilikan',
      team_member_added: 'Menambahkan anggota tim', team_member_removed: 'Menghapus anggota tim',
      team_invitation_issued: 'Mengirim undangan tim', team_invitation_accepted: 'Menerima undangan tim',
      team_role_assignment_changed: 'Mengubah penetapan peran', team_role_created: 'Membuat peran tim', team_role_updated: 'Memperbarui peran tim',
      'portal_access_request.resolved': 'Menyelesaikan permintaan akses', 'portal_access_request.approved': 'Menyetujui permintaan akses',
      'portal_access_request.rejected': 'Menolak permintaan akses',
    },
  },
};

export function TeamActivityList({ items, locale }: { items: readonly TeamActivityRow[]; locale: Locale }) {
  const t = teamActivityCopy[locale];
  const common = activityCopy[locale];
  const router = useRouter();
  const timeZone = useDisplayTimeZone();
  const short = new Intl.DateTimeFormat(locale, { timeZone, month: 'short', day: 'numeric' });
  const detailed = new Intl.DateTimeFormat(locale, {
    timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
  const opener = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<TeamActivityRow>();
  const current = selected && items.includes(selected) ? selected : undefined;
  const text = (item: TeamActivityRow) => t.events[item.event as keyof typeof t.events] ?? common[item.event as ActivityRow['event']] ?? common.event;
  const moduleLabel = (module?: TeamActivityRow['module']) => module === undefined ? t.unknown
    : module === 'teams' || module === 'roles' || module === 'accessRequests' ? t[module] : common.modules[module];
  const path = (module?: TeamActivityRow['module']) => {
    if (!module || !Object.hasOwn(paths, module)) return undefined;
    // This is the owning module's root, not an inferred exact URL or a link.
    const base = router.basepath === '/' ? '' : router.basepath;
    return base + paths[module as keyof typeof paths];
  };
  const changeValue = (field: NonNullable<TeamActivityRow['changes']>[number]['field'], value: boolean) => {
    switch (field) {
      case 'is_disabled': return value ? t.disabled : t.active;
      case 'member': return value ? t.inTeam : t.outsideTeam;
      case 'assigned': return value ? t.roleAssigned : t.roleUnassigned;
    }
  };
  return <>
    <ol className="status-history-list mt-3">
      {items.map((item, index) => {
        const Icon = item.module === 'teams' ? UsersRoundIcon : ActivityIcon;
        return <li key={index}>
          <button className="status-history-item" type="button" aria-haspopup="dialog" onClick={(event) => {
            opener.current = event.currentTarget;
            setSelected(item);
          }}>
            <Icon aria-hidden="true" className="status-history-icon" size={17} />
            <span><small>{moduleLabel(item.module)}{item.actor_name ? <> · <span>{item.actor_name}</span></> : null}</small><strong>{text(item)}</strong></span>
            <time className="status-history-short-date" dateTime={item.occurred_at}>{short.format(new Date(item.occurred_at))}</time>
            <ChevronRightIcon aria-hidden="true" className="status-history-chevron" size={15} />
          </button>
        </li>;
      })}
    </ol>
    {current && <HistoryEventDialog open onClose={() => setSelected(undefined)} opener={opener}
      title={text(current)} context={moduleLabel(current.module)} closeLabel={t.close} detailsLabel={t.closeDetails}
      facts={[
        { label: common.time, value: <time dateTime={current.occurred_at}>{detailed.format(new Date(current.occurred_at))}</time> },
        { label: current.event === 'team_ownership_transferred' ? t.newOwner : common.actor, value: current.actor_name ?? t.unknown },
        { label: common.module, value: moduleLabel(current.module) },
        ...(path(current.module) ? [{ label: t.page, value: <code>{path(current.module)}</code> }] : []),
        ...(current.subject_name ? [{ label: current.event === 'team_ownership_transferred' ? t.previousOwner : t.target, value: current.subject_name }] : []),
      ]}>
      <HistoryEventChanges label={t.changes} beforeLabel={t.before} afterLabel={t.after}
        changes={(current.changes ?? []).map(({ field, before, after }) => ({
          label: t[field], before: changeValue(field, before), after: changeValue(field, after),
        }))} />
    </HistoryEventDialog>}
  </>;
}
