import type { ReactNode } from 'react';

export function PageHeading({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header data-slot="page-heading" className="flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0">
      <h1 className="ui-title">{title}</h1>
      {description && <p className="mt-1 text-sm text-[var(--muted)]">{description}</p>}
    </div>
    {actions && <div data-slot="page-heading-actions">{actions}</div>}
  </header>;
}
