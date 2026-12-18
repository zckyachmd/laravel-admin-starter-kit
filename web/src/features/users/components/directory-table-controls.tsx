import { ArrowDownIcon, ArrowUpIcon, CheckIcon, ChevronDownIcon, Columns3Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItemIndicator, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import { directoryColumnLabels, optionalDirectoryColumns, type HiddenDirectoryColumns, type OptionalDirectoryColumn } from '../lib/directory-columns';

export function DirectoryColumnsMenu({ locale, hidden, toggle }: {
  locale: Locale; hidden: HiddenDirectoryColumns; toggle: (column: OptionalDirectoryColumn) => void;
}) {
  const ui = directoryUi[locale];
  const labels = directoryColumnLabels(locale);
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="secondary" className="users-toolbar-action users-columns-trigger" aria-label={ui.tableColumns}>
        <Columns3Icon size={16} aria-hidden="true" />
        <span className="users-columns-caption">{ui.columns}</span>
        <ChevronDownIcon size={14} aria-hidden="true" className="users-columns-caption users-toolbar-chevron" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={5} aria-label={ui.tableColumns} className="users-columns-options" loop>
      <DropdownMenuLabel className="users-columns-heading" aria-hidden="true">{ui.tableColumns}</DropdownMenuLabel>
      {optionalDirectoryColumns.map((id) => (
        <DropdownMenuCheckboxItem key={id} checked={!hidden.has(id)} onCheckedChange={() => toggle(id)}
          onSelect={(event) => event.preventDefault()}>
          <span className="users-columns-indicator">
            <DropdownMenuItemIndicator><CheckIcon size={15} aria-hidden="true" /></DropdownMenuItemIndicator>
          </span>
          {labels[id]}
        </DropdownMenuCheckboxItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function DirectoryNameSort({ locale, descending, changeDirection }: {
  locale: Locale; descending: boolean; changeDirection: (descending: boolean) => void;
}) {
  const ui = directoryUi[locale];
  const SortIcon = descending ? ArrowDownIcon : ArrowUpIcon;
  return <Button type="button" variant="ghost" className="users-sort-trigger" data-users-name-sort=""
    title={descending ? ui.sortAscending : ui.sortDescending} onClick={() => changeDirection(!descending)}>
    <span>{usersDirectoryCopy[locale].name}</span><SortIcon size={14} aria-hidden="true" />
  </Button>;
}
