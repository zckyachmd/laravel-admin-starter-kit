import { Fragment, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';

export type DataColumn<Row> = {
  id: string;
  label: ReactNode;
  render: (row: Row) => ReactNode;
  scope?: 'row';
  sort?: 'ascending' | 'descending';
  hideOnCompact?: boolean;
};

export type MenuPoint = { x: number; y: number };
type RowContext = (anchor: HTMLButtonElement, point?: MenuPoint) => void;

function anchorFor(row: HTMLTableRowElement): HTMLButtonElement | null {
  return row.querySelector('[data-row-actions]');
}

function contextMenu(event: MouseEvent<HTMLTableRowElement>, open: RowContext) {
  if (event.target instanceof Element && event.target.closest('a, button, input, textarea, select, [contenteditable], [role=button]')) return;
  const selected = window.getSelection();
  if (selected && !selected.isCollapsed) return;
  const anchor = anchorFor(event.currentTarget);
  if (!anchor) return;
  event.preventDefault();
  open(anchor, { x: event.clientX, y: event.clientY });
}

function contextKey(event: KeyboardEvent<HTMLTableRowElement>, open: RowContext) {
  if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
  if (event.target instanceof Element && event.target.closest('a[href], input, textarea, select, [contenteditable]')) return;
  const anchor = anchorFor(event.currentTarget);
  if (!anchor) return;
  event.preventDefault();
  open(anchor);
}

export function DataTable<Row>({ label, rows, rowId, columns, details, onContext }: {
  label: string;
  rows: readonly Row[];
  rowId: (row: Row) => string | number;
  columns: readonly DataColumn<Row>[];
  details?: (row: Row) => { id: string; content: ReactNode } | undefined;
  onContext?: (row: Row, anchor: HTMLButtonElement, point?: MenuPoint) => void;
}) {
  return <table className="data-table" role="table" aria-label={label}>
    <thead role="rowgroup"><tr role="row">
      {columns.map((column) => <th key={column.id} scope="col" role="columnheader" data-column={column.id}
        data-compact-hidden={column.hideOnCompact || undefined} aria-sort={column.sort}>{column.label}</th>)}
    </tr></thead>
    <tbody role="rowgroup">
      {rows.map((row) => {
        const detail = details?.(row);
        return <Fragment key={rowId(row)}>
          <tr role="row" data-expanded={Boolean(detail) || undefined}
            onContextMenu={onContext ? (event) => contextMenu(event, (anchor, point) => onContext(row, anchor, point)) : undefined}
            onKeyDown={onContext ? (event) => contextKey(event, (anchor) => onContext(row, anchor)) : undefined}>
            {columns.map((column) => {
              const Cell = column.scope === 'row' ? 'th' : 'td';
              return <Cell key={column.id} role={column.scope === 'row' ? 'rowheader' : 'cell'} data-column={column.id} scope={column.scope}
                data-compact-hidden={column.hideOnCompact || undefined}>{column.render(row)}</Cell>;
            })}
          </tr>
          {detail && <tr role="row" className="data-table-expanded" id={detail.id}><td role="cell" colSpan={columns.length}>{detail.content}</td></tr>}
        </Fragment>;
      })}
    </tbody>
  </table>;
}
