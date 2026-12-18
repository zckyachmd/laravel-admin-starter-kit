import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import './data-table-viewport.css';

type LoadState = 'pending' | 'ready' | 'loading' | 'failed' | 'end';

export function DataTableViewport({ label, state, copy, loadMore, retryDisabled, resetKey, pendingLabel, children }: {
  label: string; state: LoadState; copy: { more: string; loading: string; retry: string; end: string };
  loadMore: () => void; retryDisabled?: boolean; resetKey?: string; pendingLabel?: string; children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const endNote = useRef<HTMLDivElement>(null);
  const needsManualLoad = typeof IntersectionObserver === 'undefined';

  const [atEnd, setAtEnd] = useState(false);
  const scrolled = useRef(false);
  useLayoutEffect(() => {
    if (!resetKey || !viewport.current) return;
    viewport.current.scrollTop = 0;
    scrolled.current = false;
    setAtEnd(false);
  }, [resetKey]);
  useLayoutEffect(() => {
    const box = viewport.current;
    const note = endNote.current;
    if (state !== 'end' || !atEnd || !box || !note) return;
    if (document.documentElement.hasAttribute('data-reduce-motion') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Reveal only if the reader is still at the old end after the note enters layout.
    const remaining = box.scrollHeight - box.clientHeight - box.scrollTop;
    if (remaining > 0 && remaining <= note.offsetHeight + 2) {
      box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
  }, [state, atEnd]);
  useEffect(() => {
    const box = viewport.current;
    if (!box || !marker.current || state !== 'end' || atEnd || typeof IntersectionObserver === 'undefined') return;
    // Appending a final batch can move the marker beyond the current scroll position.
    const observer = new IntersectionObserver(([entry]) => {
      if (scrolled.current && entry?.isIntersecting) setAtEnd(true);
    }, { root: box, threshold: 1 });
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [state, atEnd]);
  useEffect(() => {
    if (state !== 'ready' || !viewport.current || !marker.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) loadMore();
    }, { root: viewport.current, rootMargin: '0px 0px 48px' });
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [state, loadMore]);

  return <div className="data-table-scroll-shell">
    <div ref={viewport} tabIndex={0} role="region" aria-label={label} className="data-table-viewport" onScroll={(event) => {
      const box = event.currentTarget;
      if (box.scrollTop > 0) scrolled.current = true;
      if (state === 'end' && !atEnd && scrolled.current && box.scrollHeight - box.clientHeight - box.scrollTop <= 1) setAtEnd(true);
    }} aria-busy={state === 'loading' || state === 'pending'}>
      {children}
      <div ref={marker} className="data-table-sentinel" aria-hidden="true" />
      {state === 'pending' && <p role="status" className="sr-only">{pendingLabel ?? copy.loading}</p>}
      {state === 'loading' && <div className="data-table-scroll-status" role="status"><Skeleton aria-hidden="true" />{copy.loading}</div>}
      {(state === 'failed' || (state === 'ready' && needsManualLoad)) && <div className="data-table-scroll-status">
        <Button type="button" variant="ghost" disabled={state === 'failed' && retryDisabled} onClick={loadMore}>{state === 'failed' ? copy.retry : copy.more}</Button>
      </div>}
      <div ref={endNote} role="status" className={state === 'end' && atEnd ? 'data-table-scroll-end' : 'sr-only'}>
        {state === 'end' && atEnd ? <span>{copy.end}</span> : null}
      </div>
    </div>
  </div>;
}
