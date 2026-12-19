import { useId, useRef, useState } from 'react';
import { ChevronDownIcon, SearchIcon, XIcon } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { SelectField } from '@/components/ui/select-field';
import { roleManagementCopy } from '@/locales/users';
import type { Locale } from '@/locales';
import { groupRolePermissions } from './role-permissions';

const actions = ['view', 'manage', 'invite', 'export', 'other'] as const;
type Action = typeof actions[number];

const knownActions = new Map<string, Action>([
  ['portal.access', 'view'], ['account.manage-own', 'manage'],
  ['users.read', 'view'], ['users.change-member-status', 'manage'],
  ['users.end-sessions', 'manage'], ['users.resend-verification', 'manage'], ['users.recover-sign-in', 'manage'],
  ['users.invite-member', 'invite'], ['users.export', 'export'],
  ['access.read', 'view'], ['activity.read', 'view'], ['audit.read', 'view'], ['diagnostics.read', 'view'],
]);
function actionFor(id: string): Action {
  return knownActions.get(id) ?? 'other';
}

export function RolePermissionPicker({ locale, permissions, original, selected, onChange, labelledBy }: {
  locale: Locale; permissions: readonly string[]; original: ReadonlySet<string>; selected: ReadonlySet<string>;
  onChange: (id: string, value: boolean) => void; labelledBy: string;
}) {
  const t = roleManagementCopy[locale];
  const heading = useId();
  const container = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const groups = groupRolePermissions(locale, permissions);
  const needle = query.trim().toLocaleLowerCase(locale);
  const visible = groups.map((group) => ({
    ...group,
    options: group.options.filter(({ id, label }) => `${group.label} ${label} ${id}`.toLocaleLowerCase(locale).includes(needle)),
  })).filter(({ options }) => options.length > 0);
  const columns = actions.filter((action) => groups.some(({ options }) => options.some(({ id }) => actionFor(id) === action)));

  function jumpTo(group: string) {
    if (!groups.some((item) => item.group === group)) return;
    setQuery('');
    setExpanded((previous) => ({ ...previous, [group]: true }));
    requestAnimationFrame(() => {
      const target = Array.from(container.current?.querySelectorAll<HTMLElement>('[data-permission-target]') ?? [])
        .find((element) => element.dataset.permissionTarget === group && element.getClientRects().length > 0);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
  }

  function checkbox({ id, label }: { id: string; label: string }) {
    const difference = selected.has(id) === original.has(id) ? '' : selected.has(id) ? 'added' : 'removed';
    return <label key={id} className="roles-permission-option" data-difference={difference}>
      <span className="wrap-anywhere">{label}</span>
      {difference && <span className="roles-permission-difference" aria-hidden="true">{difference === 'added' ? '+' : '−'}</span>}
      <Checkbox value={id} checked={selected.has(id)} onChange={(event) => onChange(id, event.currentTarget.checked)}/>
    </label>;
  }

  if (groups.length === 0) return <p>{t.noPermissions}</p>;
  return <div ref={container} className="roles-permission-picker">
    <div className="roles-permission-toolbar">
      <InputGroup>
        <SearchIcon size={16} aria-hidden="true"/>
        <InputGroupInput ref={search} type="search" value={query} placeholder={t.findPermission} aria-label={t.findPermission}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}/>
        {query && <InputGroupButton onClick={() => { setQuery(''); search.current?.focus(); }} aria-label={t.clearPermissionSearch}>
          <XIcon size={16} aria-hidden="true"/>
        </InputGroupButton>}
      </InputGroup>
      <label className="sr-only" htmlFor={heading + '-jump'}>{t.jumpToGroup}</label>
      <SelectField id={heading + '-jump'} value="jump" nonModal onValueChange={jumpTo} renderValue={() => t.jumpShort}
        options={[{ value: 'jump', label: t.jumpToGroup }, ...groups.map(({ group, label }) => ({ value: group, label }))]}/>
    </div>
    {visible.length === 0 ? <p className="roles-catalogue-empty">{t.noPermissionMatches}</p> : <>
      <table className="roles-permission-matrix" aria-labelledby={labelledBy}>
        <thead><tr><th scope="col">{t.permissionModule}</th>
          {columns.map((action) => <th scope="col" key={action}>{t.permissionActions[action]}</th>)}
        </tr></thead>
        <tbody>{visible.map(({ group, label, options }) => <tr key={group}>
          <th scope="row" tabIndex={-1} data-permission-target={group}>{label}</th>
          {columns.map((action) => {
            const items = options.filter(({ id }) => actionFor(id) === action);
            return <td key={action}>{items.length > 0 ? items.map(checkbox)
              : <><span aria-hidden="true" className="roles-permission-dash">–</span><span className="sr-only">{t.noPermissionAction}</span></>}</td>;
          })}
        </tr>)}</tbody>
      </table>
      <div className="roles-permission-checklist">{visible.map(({ group, label, options }) => {
        const originalGroup = groups.find((item) => item.group === group)!;
        const open = needle !== '' || (expanded[group] ?? group === groups[0]?.group);
        const count = originalGroup.options.filter(({ id }) => selected.has(id)).length;
        const panelId = heading + '-' + group;
        return <section key={group} className="roles-permission-group" aria-label={label}>
          <h3><button className="roles-permission-group-toggle" type="button" data-permission-target={group}
            aria-expanded={open} aria-controls={panelId} aria-disabled={needle !== '' || undefined}
            onClick={() => { if (!needle) setExpanded((previous) => ({ ...previous, [group]: !open })); }}>
            <span>{label}</span><span className="roles-permission-group-meta">{t.permissionSelection(count, originalGroup.options.length)}
              <ChevronDownIcon size={16} aria-hidden="true"/>
            </span>
          </button></h3>
          <div id={panelId} hidden={!open}>{options.map(checkbox)}</div>
        </section>;
      })}</div>
    </>}
  </div>;
}
