import { Fragment, useMemo, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { tableFeatures, useTable, type CellContext, type ColumnDef, type HeaderContext, type RowData } from '@tanstack/react-table';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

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

function presentationFeatures<Row extends RowData>() {
  // The API already sorts, filters, and pages the authorized result set.
  return tableFeatures({ columnMeta: {} as DataColumn<Row> });
}

type Presentation<Row extends RowData> = ReturnType<typeof presentationFeatures<Row>>;

function renderHeader<Row extends RowData>({ column }: HeaderContext<Presentation<Row>, Row>) {
  return column.columnDef.meta?.label;
}

function renderCell<Row extends RowData>({ column, row }: CellContext<Presentation<Row>, Row>) {
  return column.columnDef.meta?.render(row.original);
}

export function DataTable<Row extends RowData>({ label, rows, rowId, columns, details, onContext }: {
  label: string;
  rows: readonly Row[];
  rowId: (row: Row) => string | number;
  columns: readonly DataColumn<Row>[];
  details?: (row: Row) => { id: string; content: ReactNode } | undefined;
  onContext?: (row: Row, anchor: HTMLButtonElement, point?: MenuPoint) => void;
}) {
  const features = useMemo(() => presentationFeatures<Row>(), []);
  const data = useMemo(() => [...rows], [rows]);
  const definitions = useMemo<ColumnDef<Presentation<Row>, Row>[]>(() => columns.map((column) => ({
    id: column.id, header: renderHeader<Row>, cell: renderCell<Row>, meta: column,
  })), [columns]);
  const table = useTable({ features, columns: definitions, data, getRowId: (row) => String(rowId(row)) });

  return <Table className="data-table" role="table" aria-label={label}>
    <TableHeader role="rowgroup">
      {table.getHeaderGroups().map((group) => <TableRow key={group.id} role="row">
        {group.headers.map((header) => {
          const presentation = header.column.columnDef.meta;
          return <TableHead key={header.id} scope="col" role="columnheader" data-column={header.column.id}
            data-compact-hidden={presentation?.hideOnCompact || undefined} aria-sort={presentation?.sort}>
            {header.isPlaceholder ? null : <table.FlexRender header={header} />}
          </TableHead>;
        })}
      </TableRow>)}
    </TableHeader>
    <TableBody role="rowgroup">
      {table.getRowModel().rows.map((row) => {
        const detail = details?.(row.original);
        return <Fragment key={row.id}>
          <TableRow role="row" data-expanded={Boolean(detail) || undefined}
            onContextMenu={onContext ? (event) => contextMenu(event, (anchor, point) => onContext(row.original, anchor, point)) : undefined}
            onKeyDown={onContext ? (event) => contextKey(event, (anchor) => onContext(row.original, anchor)) : undefined}>
            {row.getAllCells().map((cell) => {
              const presentation = cell.column.columnDef.meta;
              const props = { 'data-column': cell.column.id, 'data-compact-hidden': presentation?.hideOnCompact || undefined };
              return presentation?.scope === 'row'
                ? <TableHead key={cell.id} role="rowheader" scope="row" {...props}><table.FlexRender cell={cell} /></TableHead>
                : <TableCell key={cell.id} role="cell" {...props}><table.FlexRender cell={cell} /></TableCell>;
            })}
          </TableRow>
          {detail && <TableRow role="row" className="data-table-expanded" id={detail.id}>
            <TableCell role="cell" colSpan={columns.length}>{detail.content}</TableCell>
          </TableRow>}
        </Fragment>;
      })}
    </TableBody>
  </Table>;
}
