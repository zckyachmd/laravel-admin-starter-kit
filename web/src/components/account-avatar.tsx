import { useState } from 'react';
import { cn } from '@/lib/utils';

export function AccountAvatar({ name, email, src, locale }: { name: string; email: string; src?: string; locale: string }) {
  const [failed, setFailed] = useState<string>();
  const initials = name.trim().split(/\s+/, 2).map((word) => Array.from(word)[0]).join('') || Array.from(email)[0] || 'P';
  return <span className={cn('portal-avatar', 'portal-avatar-photo')} aria-hidden="true">
    {src && failed !== src ? <img src={src} alt="" onError={() => setFailed(src)} /> : initials.toLocaleUpperCase(locale)}
  </span>;
}
