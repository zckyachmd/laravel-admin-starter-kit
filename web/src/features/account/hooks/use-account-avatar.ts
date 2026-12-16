import { useEffect, useState } from 'react';
import { fetchAvatar } from '../api/avatar-api';

export function useAccountAvatar(accountId: number, hasAvatar: boolean) {
  const [active, setActive] = useState<{ accountId: number; url: string }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!hasAvatar) return;
    const controller = new AbortController();
    let url: string | undefined;
    void fetchAvatar(accountId, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      if (!blob) { setActive(undefined); return; }
      url = URL.createObjectURL(blob);
      setActive({ accountId, url });
    }).catch(() => { if (!controller.signal.aborted) setActive(undefined); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [accountId, hasAvatar, revision]);
  return { avatar: hasAvatar && active?.accountId === accountId ? active.url : undefined, refresh: () => setRevision((value) => value + 1) };
}
