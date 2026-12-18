import { SearchXIcon, UsersRoundIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { usersDirectoryCopy } from '@/locales/users';
import './directory-empty.css';

export function DirectoryEmpty({ locale, state, recover }: {
  locale: Locale;
  state: 'directory' | 'filtered' | 'page';
  recover?: () => void;
}) {
  const t = usersDirectoryCopy[locale];
  const Icon = state === 'directory' ? UsersRoundIcon : SearchXIcon;
  const title = state === 'directory' ? t.emptyDirectoryTitle : state === 'page' ? t.emptyPageTitle : t.empty;
  const description = state === 'directory' ? t.emptyDirectoryDetail : state === 'page' ? t.emptyPageDetail : t.emptyFilteredDetail;

  return <div className="users-table-empty">
    <div className="users-empty-mark" aria-hidden="true"><Icon size={21} strokeWidth={1.7} /></div>
    <div className="users-empty-message" role="status" aria-atomic="true">
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
    {recover && <Button variant="secondary" type="button" onClick={recover}>{state === 'page' ? t.emptyFirstPage : t.emptyShowAll}</Button>}
  </div>;
}
