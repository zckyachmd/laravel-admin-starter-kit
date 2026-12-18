import { ArrowRightIcon, ChevronDownIcon, XIcon } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import './history-event-dialog.css';

type Fact = { label: string; value: ReactNode };
type Change = { label: string; before: ReactNode; after: ReactNode };
type Props = {
  open: boolean;
  onClose: () => void;
  opener: RefObject<HTMLElement | null>;
  context: string;
  title: string;
  detailsLabel: string;
  closeLabel: string;
  facts: readonly Fact[];
  children?: ReactNode;
  layer?: 'above-drawer';
};

export function HistoryEventDialog({ open, onClose, opener, context, title, detailsLabel, closeLabel, facts, children, layer }: Props) {
  return <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    {open && <DialogContent layer={layer} className="history-event-dialog" onCloseAutoFocus={(event) => {
      event.preventDefault();
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    }}>
      <header className="ui-dialog-header history-event-dialog-heading">
        <div><DialogDescription>{context}</DialogDescription><DialogTitle className="ui-dialog-title">{title}</DialogTitle></div>
        <DialogClose className="ui-dialog-icon" type="button" aria-label={detailsLabel}><XIcon aria-hidden="true" /></DialogClose>
      </header>
      <div className="history-event-dialog-body" data-dialog-scroll-body="">
        <dl className="history-event-facts">
          {facts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {children}
      </div>
      <footer className="history-event-dialog-footer">
        <DialogClose asChild><Button variant="secondary">{closeLabel}</Button></DialogClose>
      </footer>
    </DialogContent>}
  </Dialog>;
}

export function HistoryEventSection({ label, children }: { label: string; children: ReactNode }) {
  return <section className="history-event-dialog-section"><h3>{label}</h3><p>{children}</p></section>;
}

export function HistoryEventChanges({ label, beforeLabel, afterLabel, changes }: {
  label: string; beforeLabel: string; afterLabel: string; changes: readonly Change[];
}) {
  if (changes.length === 0) return null;
  return <details className="history-event-dialog-section history-event-changes">
    <summary><span>{label}</span><span className="history-event-count">{changes.length}</span><ChevronDownIcon size={14} aria-hidden="true" /></summary>
    <div className="history-event-change-list">
      {changes.map((change) => <div className="history-event-change" key={change.label}>
        <h4>{change.label}</h4>
        <dl className="history-event-transition">
          <div><dt>{beforeLabel}</dt><dd>{change.before}</dd></div>
          <ArrowRightIcon size={14} aria-hidden="true" />
          <div><dt>{afterLabel}</dt><dd>{change.after}</dd></div>
        </dl>
      </div>)}
    </div>
  </details>;
}
