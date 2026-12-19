import { useId, useRef, useState } from 'react';
import { CheckIcon, ChevronDownIcon, MinusIcon, SearchIcon, XIcon } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { roleManagementCopy } from '@/locales/users';
import type { Locale } from '@/locales';
import { groupRolePermissions, permissionColumns } from './role-permissions';

export function RolePermissionPicker({ locale, permissions, selected, onChange, labelledBy }: {
  locale: Locale; permissions: readonly string[]; selected: ReadonlySet<string>;
  onChange: (id: string, value: boolean) => void; labelledBy: string;
}) {
  const t = roleManagementCopy[locale];
  const heading = useId();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const groups = groupRolePermissions(locale, permissions);
  const needle = query.trim().toLocaleLowerCase(locale);
  const visible = groups.map((group) => ({
    ...group,
    options: group.options.filter(({ id, label }) => `${group.label} ${label} ${id}`.toLocaleLowerCase(locale).includes(needle)),
  })).filter(({ options }) => options.length > 0);
  const presets = groups.map(({ group, label, options }) => ({ group, label, keys: options.filter((option) => option.preset).map(({ id }) => id) }))
    .filter(({ keys }) => keys.length > 0);

  function checkbox({ id, label }: { id: string; label: string }) {
    return <label key={id} className="roles-permission-option">
      <Checkbox value={id} checked={selected.has(id)} onChange={(event) => onChange(id, event.currentTarget.checked)}/>
      <span className="wrap-anywhere">{label}</span>
    </label>;
  }

  if (groups.length === 0) return <p>{t.noPermissions}</p>;
  return <div className="roles-permission-picker">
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
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger type="button" className="ui-input ui-select-trigger ui-select-field-trigger" disabled={presets.length === 0}>
          <span>{t.permissionPresets}</span><ChevronDownIcon size={16} aria-hidden="true"/>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="roles-preset-menu">
          <DropdownMenuLabel className="px-2 py-1 text-xs text-[var(--muted)]">{t.readPermissionPresets}</DropdownMenuLabel>
          {presets.map(({ group, label, keys }) => {
            const count = keys.filter((id) => selected.has(id)).length;
            const checked = count === keys.length ? true : count > 0 ? 'indeterminate' : false;
            return <DropdownMenuCheckboxItem key={group} checked={checked}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(enabled) => {
                keys.forEach((id) => onChange(id, enabled));
                if (enabled) setExpanded((previous) => ({ ...previous, [group]: true }));
              }}>
              <span className="roles-preset-indicator" aria-hidden="true">
                {checked === true ? <CheckIcon size={13}/> : checked === 'indeterminate' ? <MinusIcon size={13}/> : null}
              </span>
              <span>{label}</span>
            </DropdownMenuCheckboxItem>;
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <div className="roles-permission-body">
      {visible.length === 0 ? <p className="roles-catalogue-empty">{t.noPermissionMatches}</p> : <>
        <table className="roles-permission-matrix" aria-labelledby={labelledBy}>
          <thead><tr><th scope="col">{t.permissionModule}</th>
            {permissionColumns.map((action) => <th scope="col" key={action}>{t.permissionActions[action]}</th>)}
          </tr></thead>
          <tbody>{visible.map(({ group, label, options }) => <tr key={group}>
            <th scope="row">{label}</th>
            {permissionColumns.map((action) => {
              const items = options.filter(({ column }) => column === action);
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
            <h3><button className="roles-permission-group-toggle" type="button"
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
    </div>
  </div>;
}
