import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { DashboardOverview } from '@/features/dashboard/components/dashboard-overview';

test('does not advertise workspace routes that were not provided', () => {
  const markup = renderToStaticMarkup(<DashboardOverview locale="id" />);
  expect(markup).not.toContain('Pintasan');
  expect(markup).toContain('href="#dashboard-profile"');
  expect(markup).toContain('href="#dashboard-security"');
});

test('renders actual destination paths including prefix and locale when provided', () => {
  const markup = renderToStaticMarkup(
    <MemoryRouter>
      <DashboardOverview locale="id" links={{ users: '/workspace/users?lang=id', settings: '/workspace/settings?lang=id' }} />
    </MemoryRouter>,
  );
  expect(markup).toContain('Pintasan');
  expect(markup).toContain('href="/workspace/users?lang=id"');
  expect(markup).toContain('href="/workspace/settings?lang=id"');
});
