import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import { Command } from 'cmdk';
import { CheckIcon, ChevronDownIcon, SearchIcon } from 'lucide-react';
import { useRef, useState, type ReactNode, type Ref } from 'react';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

type Option = { value: string; label: string };
type SelectFieldProps = {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly Option[];
  density?: 'compact';
  triggerRef?: Ref<HTMLButtonElement>;
  nonModal?: boolean;
  contentClassName?: string;
  search?: { label: string; empty: string };
  renderValue?: (value: string, label: string) => ReactNode;
};

export function SelectField({ search, ...props }: SelectFieldProps) {
  if (search) return <SearchableSelect search={search} {...props} />;
  // Radix Select locks the surrounding page; inline filters use a nonmodal choice menu.
  if (props.nonModal) return <MenuSelect {...props} />;
  return <Select value={props.value} onValueChange={props.onValueChange}>
    <SelectTrigger data-density={props.density} id={props.id} ref={props.triggerRef} className="ui-select-field-trigger"><SelectValue>{props.renderValue ? optionValue(props.value, props.options, props.renderValue) : undefined}</SelectValue></SelectTrigger>
    <SelectContent className={props.contentClassName} data-density={props.density} align={props.density === 'compact' ? 'start' : undefined}
      collisionPadding={props.density === 'compact' ? 8 : undefined}>{props.options.map(({ value, label }) => <SelectItem value={value} key={value}>{label}</SelectItem>)}</SelectContent>
  </Select>;
}

function optionValue(value: string, options: readonly Option[], renderValue: SelectFieldProps['renderValue']) {
  const label = options.find((option) => option.value === value)?.label ?? '';
  return renderValue ? renderValue(value, label) : label;
}

function MenuSelect({ id, value, onValueChange, options, triggerRef, density, renderValue, contentClassName }: SelectFieldProps) {
  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger type="button" data-slot="select-trigger" data-density={density} id={id} ref={triggerRef}
      className="ui-input ui-select-trigger ui-select-field-trigger">
      <span data-slot="select-value">{optionValue(value, options, renderValue)}</span>
      <ChevronDownIcon size={16} aria-hidden="true" />
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content align="start" sideOffset={5} collisionPadding={8}
        data-density={density} className={cn('ui-select-content ui-select-menu-content', contentClassName)}
        onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}>
        <DropdownMenu.RadioGroup className="ui-select-viewport" value={value} onValueChange={onValueChange}>
          {options.map((option) => <DropdownMenu.RadioItem className="ui-select-item" key={option.value} value={option.value}>
            <span>{option.label}</span>
            <DropdownMenu.ItemIndicator><CheckIcon size={16} aria-hidden="true" /></DropdownMenu.ItemIndicator>
          </DropdownMenu.RadioItem>)}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}

function SearchableSelect({ id, value, onValueChange, options, triggerRef, search, density, nonModal, renderValue, contentClassName }: SelectFieldProps & { search: NonNullable<SelectFieldProps['search']> }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger data-slot="select-trigger" data-density={density} id={id} ref={triggerRef} className="ui-input ui-select-trigger ui-select-field-trigger">
      <span data-slot="select-value">{optionValue(value, options, renderValue)}</span><ChevronDownIcon size={16} aria-hidden="true" />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content data-density={density} data-scroll-chain={nonModal || undefined} align="start" sideOffset={5} collisionPadding={8}
        className={cn('ui-select-content ui-select-search-content', contentClassName)} aria-label={search.label}
        onOpenAutoFocus={(event) => { event.preventDefault(); input.current?.focus({ preventScroll: true }); }}
        onKeyDown={(event) => {
          // Escape closes this surface, not an ancestor filter panel or dialog.
          if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); }
        }}>
        <Command>
          <div className="ui-select-search-input">
            <SearchIcon size={16} aria-hidden="true" />
            <Command.Input ref={input} placeholder={search.label} aria-label={search.label} autoComplete="off" />
          </div>
          <Command.List className="ui-select-viewport">
            <Command.Empty>{search.empty}</Command.Empty>
            {options.map((option) =>
              <Command.Item key={option.value} value={option.value} keywords={[option.label]}
                className="ui-select-item" onSelect={() => { onValueChange(option.value); setOpen(false); }}>
                <span>{option.label}</span>{option.value === value && <CheckIcon size={16} aria-hidden="true" />}
              </Command.Item>)}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
