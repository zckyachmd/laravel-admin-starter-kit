import { ChevronFirstIcon, ChevronLastIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';

export const tablePageSizes = [10, 25, 50] as const;
export type TablePageSize = typeof tablePageSizes[number];

export type TablePagerCopy = {
  label: string; range: (first: string, end: string, total: string) => string;
  first: string; previous: string; next: string; last: string;
  jump: string; pageSize: string; count: (total: string) => string;
};

export function DataTablePager({ locale, copy, current, last, total, count, pageSize, changePageSize, changePage, pendingLabel }: {
  locale: string; copy: TablePagerCopy;
  current: number; last: number; total: number; count: number; pageSize: TablePageSize;
  changePage: (page: number) => void; changePageSize: (pageSize: TablePageSize) => void; pendingLabel?: string;
}) {
  const jumpId = useId();
  const [jumpOpen, setJumpOpen] = useState(false);
  const jumpGroup = useRef<HTMLDivElement>(null);
  const jumpTrigger = useRef<HTMLButtonElement>(null);
  const jumpField = useRef<HTMLInputElement>(null);
  const format = new Intl.NumberFormat(locale);
  const first = count ? (current - 1) * pageSize + 1 : 0;
  const end = count ? Math.min(total, first + count - 1) : 0;
  const sizeId = useId();

  useEffect(() => {
    if (!jumpOpen) return;
    jumpField.current?.focus();
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !jumpGroup.current?.contains(event.target)) setJumpOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [jumpOpen]);

  function closeJump() {
    setJumpOpen(false);
    jumpTrigger.current?.focus({ preventScroll: true });
  }

  function jump(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingLabel) return;
    const value = Number(new FormData(event.currentTarget).get('page'));
    if (Number.isSafeInteger(value) && value >= 1 && value <= last) {
      closeJump();
      if (value !== current) changePage(value);
    }
  }

  return <nav className="data-table-pager" aria-label={copy.label} aria-busy={Boolean(pendingLabel)}>
    <span role="status" className="sr-only">{pendingLabel}</span>
    <div className="data-table-pager-summary">
      <span>{copy.range(format.format(first), format.format(end), format.format(total))}</span>
    </div>
    <div className="data-table-pager-controls">
      <label htmlFor={sizeId} className="data-table-page-size">
        <span>{copy.pageSize}</span>
        <select id={sizeId} className="ui-input" value={pageSize} disabled={Boolean(pendingLabel)}
          onChange={(event) => {
            const next = tablePageSizes.find((size) => String(size) === event.currentTarget.value);
            if (next) changePageSize(next);
          }}>
          {tablePageSizes.map((size) => <option key={size} value={size}>{format.format(size)}</option>)}
        </select>
      </label>
      <div className="data-table-page-step">
      <Button type="button" variant="ghost" disabled={current <= 1} aria-disabled={pendingLabel ? true : undefined} aria-label={copy.previous} onClick={() => !pendingLabel && changePage(current - 1)}><ChevronLeftIcon aria-hidden="true" size={16} /></Button>
      <div ref={jumpGroup} className="data-table-page-picker"
        onBlur={event => {
          if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setJumpOpen(false);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && jumpOpen) { event.stopPropagation(); closeJump(); }
        }}>
        <Button ref={jumpTrigger} variant="ghost" className="data-table-page-picker-trigger"
          aria-label={copy.jump} aria-describedby={jumpId + '-current'} aria-expanded={jumpOpen} aria-controls={jumpOpen ? jumpId : undefined}
          aria-disabled={pendingLabel ? true : undefined} onClick={() => !pendingLabel && setJumpOpen(value => !value)}>
          <span id={jumpId + '-current'}><span aria-hidden="true">{format.format(current)} / {format.format(last)}</span><span className="sr-only">{format.format(current)} {copy.count(format.format(last))}</span></span>
        </Button>
        {jumpOpen && <form id={jumpId} onSubmit={jump} className="data-table-page-jump">
          <label htmlFor={jumpId + '-value'}>{copy.jump}</label>
          <input ref={jumpField} id={jumpId + '-value'} className="ui-input" type="number" name="page" inputMode="numeric" min={1} max={last} defaultValue={current} required />
          <Button variant="secondary" type="submit">{locale === 'id' ? 'Buka' : 'Go'}</Button>
          <div className="data-table-page-jump-boundaries">
            <Button type="button" variant="ghost" disabled={current <= 1 || Boolean(pendingLabel)}
              aria-label={copy.first} onClick={() => { closeJump(); changePage(1); }}><ChevronFirstIcon aria-hidden="true" size={16} /></Button>
            <Button type="button" variant="ghost" disabled={current >= last || Boolean(pendingLabel)}
              aria-label={copy.last} onClick={() => { closeJump(); changePage(last); }}><ChevronLastIcon aria-hidden="true" size={16} /></Button>
          </div>
        </form>}
      </div>
      <Button type="button" variant="ghost" disabled={current >= last} aria-disabled={pendingLabel ? true : undefined} aria-label={copy.next} onClick={() => !pendingLabel && changePage(current + 1)}><ChevronRightIcon aria-hidden="true" size={16} /></Button>
      </div>
    </div>
  </nav>;
}
