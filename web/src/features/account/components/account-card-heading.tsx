import type { ReactNode, Ref } from 'react';
import type { LucideIcon } from 'lucide-react';

export function AccountCardHeading({ icon: Icon, title, description, id, titleRef, action }: {
  icon: LucideIcon;
  title: string;
  description: string;
  id?: string;
  titleRef?: Ref<HTMLHeadingElement>;
  action?: ReactNode;
}) {
  return <header className="account-card-header account-card-heading">
    <span className="account-card-icon"><Icon size={20} aria-hidden="true" /></span>
    <div className="account-card-heading-copy">
      <h2 id={id} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h2>
      <p>{description}</p>
    </div>
    {action}
  </header>;
}
