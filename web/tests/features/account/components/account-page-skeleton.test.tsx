import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { AccountPageSkeleton } from '@/features/account/components/account-page-skeleton';

test.each(['#account-profile', '#account-appearance', '#account-security', '#account-sessions'])('represents the shape of %s without announcing placeholders', (hash) => {
  const html = renderToStaticMarkup(<AccountPageSkeleton hash={hash} />);
  expect(html).toContain('class="account-page-skeleton');
  expect(html).toContain('aria-hidden="true"');
  expect(html.match(/data-slot="skeleton"/g)?.length).toBeGreaterThanOrEqual(18);
  expect(html).not.toContain('<button');
});
