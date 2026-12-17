import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import './data-table-viewport.css';

type LoadState = 'ready' | 'loading' | 'failed' | 'end';

export function DataTableViewport({ label, state, copy, loadMore, children }: {
  label: string; state: LoadState; copy: { more: string; loading: string; retry: string; end: string };
  loadMore: () => void; children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);

  const [atEnd, setAtEnd] = useState(false);
  const scrolled = useRef(false);
  useEffect(() => {
    const box = viewport.current;
    if (!box || !marker.current || state !== 'end' || typeof IntersectionObserver === 'undefined') return;
    // Appending a final batch can move the marker beyond the current scroll position.
    const observer = new IntersectionObserver(([entry]) => setAtEnd(scrolled.current && !!entry?.isIntersecting), { root: box });
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [state]);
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
      if (state === 'end') setAtEnd(scrolled.current && box.scrollHeight - box.clientHeight - box.scrollTop <= 2);
    }} aria-busy={state === 'loading'}>
      {children}
      {state !== 'end' && <div ref={marker} className="data-table-sentinel" aria-hidden="true" />}
      <div className="data-table-tail" aria-live="polite">
        {state === 'loading' ? <><Skeleton aria-hidden="true" />{copy.loading}</>
        : state === 'end' ? (atEnd ? copy.end : null)
        : <Button type="button" variant="ghost" onClick={loadMore}>{state === 'failed' ? copy.retry : copy.more}</Button>}
      </div>
      {state === 'end' && <div ref={marker} className="data-table-sentinel" aria-hidden="true" />}
    </div>
  </div>;
}
