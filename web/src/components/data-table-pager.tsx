import { ChevronFirstIcon, ChevronLastIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useId, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export const tablePageSizes = [10, 25, 50] as const;
export type TablePageSize = typeof tablePageSizes[number];

export type TablePagerCopy = {
  label: string; range: (first: string, end: string, total: string) => string;
  first: string; previous: string; next: string; last: string; size: string;
  sizeLabel: (size: number) => string; jump: string; count: (total: string) => string;
};

export function DataTablePager({ locale, copy, current, last, total, count, pageSize, changePage, changeSize }: {
  locale: string; copy: TablePagerCopy;
  current: number; last: number; total: number; count: number; pageSize: TablePageSize;
  changePage: (page: number) => void; changeSize: (size: TablePageSize) => void;
}) {
  const jumpId = useId();
  const format = new Intl.NumberFormat(locale);
  const first = count ? (current - 1) * pageSize + 1 : 0;
  const end = count ? Math.min(total, first + count - 1) : 0;

  function jump(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(new FormData(event.currentTarget).get('page'));
    if (Number.isSafeInteger(value) && value >= 1 && value <= last && value !== current) changePage(value);
  }

  return <nav className="data-table-pager" aria-label={copy.label}>
    <div className="data-table-pager-summary">
      <span>{copy.range(format.format(first), format.format(end), format.format(total))}</span>
      <Select value={String(pageSize)} onValueChange={(size) => {
        const chosen = tablePageSizes.find((value) => String(value) === size);
        if (chosen) changeSize(chosen);
      }}>
        <SelectTrigger aria-label={copy.size} className="data-table-page-size"><SelectValue /></SelectTrigger>
        <SelectContent>{tablePageSizes.map((size) => <SelectItem key={size} value={String(size)}>{copy.sizeLabel(size)}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <div className="data-table-pager-controls">
      <Button type="button" variant="ghost" disabled={current <= 1} aria-label={copy.first} onClick={() => changePage(1)}><ChevronFirstIcon aria-hidden="true" size={16} /></Button>
      <Button type="button" variant="ghost" disabled={current <= 1} aria-label={copy.previous} onClick={() => changePage(current - 1)}><ChevronLeftIcon aria-hidden="true" size={16} /></Button>
      <form key={current} onSubmit={jump} className="data-table-page-jump">
        <label htmlFor={jumpId} className="sr-only">{copy.jump}</label>
        <input id={jumpId} className="ui-input" type="number" name="page" inputMode="numeric" min={1} max={last} defaultValue={current} required />
        <span>{copy.count(format.format(last))}</span>
      </form>
      <Button type="button" variant="ghost" disabled={current >= last} aria-label={copy.next} onClick={() => changePage(current + 1)}><ChevronRightIcon aria-hidden="true" size={16} /></Button>
      <Button type="button" variant="ghost" disabled={current >= last} aria-label={copy.last} onClick={() => changePage(last)}><ChevronLastIcon aria-hidden="true" size={16} /></Button>
    </div>
  </nav>;
}
