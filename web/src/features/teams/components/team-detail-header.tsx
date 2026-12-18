import { ArrowLeftIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { PortalLink } from '@/lib/portal-routing';
import { Badge } from '@/components/ui/badge';
import './team-detail-header.css';

type Section = { href: string; name: string; current: boolean };

export function TeamDetailHeader({ title, back, access, sectionLabel, sections }: {
  title: string; back?: { href: string; label: string }; access?: string; sectionLabel: string; sections: readonly Section[];
}) {
  const current = useRef<HTMLAnchorElement>(null);
  const activeHref = sections.find((section) => section.current)?.href;
  useEffect(() => {
    const link = current.current;
    const rail = link?.parentElement;
    if (!link || !rail || rail.scrollWidth <= rail.clientWidth) return;
    const track = rail.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.right > track.right) rail.scrollLeft += item.right - track.right;
    else if (item.left < track.left) rail.scrollLeft -= track.left - item.left;
  }, [sections.length, activeHref]);
  return <header className="team-detail-header">
    {back && <PortalLink to={back.href} className="team-detail-back"><ArrowLeftIcon size={15} aria-hidden="true" />{back.label}</PortalLink>}
    <div className="team-detail-title"><h1 className="ui-title">{title}</h1>{access && <Badge variant="outline">{access}</Badge>}</div>
    {sections.length > 1 && <nav aria-label={sectionLabel} className="team-detail-rail">
      {sections.map(({ href, name, current: active }) => <PortalLink key={href} to={href}
        ref={active ? current : undefined} aria-current={active ? 'page' : undefined}>{name}</PortalLink>)}
    </nav>}
  </header>;
}

export function TeamSectionHeading({ title, description, actions }: {
  title: string; description?: string; actions?: ReactNode;
}) {
  return <div className="team-section-heading">
    <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
    {actions && <div data-slot="page-heading-actions">{actions}</div>}
  </div>;
}
