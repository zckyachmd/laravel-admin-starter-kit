import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogHeader } from './dialog';
import './drawer.css';

export function Drawer({ title, closeLabel, onClose, children }: {
  title: string; closeLabel: string; onClose: () => void; children: ReactNode;
}) {
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="ui-side-drawer" aria-describedby={undefined}>
      <DialogHeader title={title} closeLabel={closeLabel} />
      <div className="ui-side-drawer-body" data-dialog-scroll-body="">{children}</div>
    </DialogContent>
  </Dialog>;
}
