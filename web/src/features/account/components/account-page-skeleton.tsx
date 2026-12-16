import './account-page-skeleton.css';
import { accountSectionFromHash, accountSections } from '../account-sections';
import { Skeleton } from '@/components/ui/skeleton';

export function AccountPendingRows({ count = 3, actions = true }: { count?: number; actions?: boolean }) {
  return <div aria-hidden="true">{Array.from({ length: count }, (_, index) => <div key={index}
    className="grid min-h-15 grid-cols-[2.125rem_minmax(0,1fr)_auto] items-center gap-2.5 border-t border-[var(--line)] py-2">
    <Skeleton className="size-8 rounded-lg" />
    <div className="grid min-w-0 gap-1.5"><Skeleton className="h-3 w-2/3 max-w-28" /><Skeleton className="h-2.5 w-full max-w-36" /></div>
    {actions && <Skeleton className="h-8 w-16 sm:w-24" />}
  </div>)}</div>;
}

export function AccountPageSkeleton({ hash }: { hash: string }) {
  const section = accountSectionFromHash(hash) ?? 'profile';
  return <div className="account-page-skeleton grid gap-4" aria-hidden="true">
    <header className="grid gap-3"><Skeleton className="h-8 w-24" /><Skeleton className="h-3.5 w-3/4 max-w-72" /></header>
    <div className="flex min-h-10 items-center gap-4 border-b border-[var(--line)] sm:gap-6">
      {accountSections.map((tab) => <Skeleton key={tab} className="h-3 w-10 sm:w-14" />)}
    </div>
    {section === 'profile' ? <>
      <div className="grid min-h-30 grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
        <Skeleton className="size-14 rounded-full" />
        <div className="grid gap-2"><Skeleton className="h-5 w-2/3 max-w-52" /><Skeleton className="h-3 w-4/5 max-w-64" /></div>
      </div>
      <div className="grid gap-3.5 min-[1050px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {[0, 1].map((panel) => <div className="ui-panel account-identity" key={panel}>
          <div className="mb-3 grid gap-2"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-56 max-w-full" /></div>
          <AccountPendingRows count={2} actions={panel === 0} />
        </div>)}
      </div>
    </> : <div className="ui-panel p-4">
      <div className="mb-4 grid gap-2"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-56 max-w-full" /></div>
      <AccountPendingRows />
      {section === 'appearance' && <Skeleton className="mt-3 ml-auto h-9 w-28" />}
    </div>}
  </div>;
}
