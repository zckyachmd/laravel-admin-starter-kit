import { renderToStaticMarkup } from 'react-dom/server';
import { PortalRouterFixture } from '../../support/portal-router-fixture';
import { expect, test } from 'vitest';
import { DashboardOverview } from '@/features/dashboard/components/dashboard-overview';

test('does not advertise workspace routes that were not provided', () => {
  const markup = renderToStaticMarkup(<DashboardOverview locale="id" />);
  expect(markup).not.toContain('Pintasan');
  expect(markup).toContain('href="#account-profile"');
  expect(markup).toContain('href="#account-security"');
});

test('renders actual destination paths including prefix and locale when provided', () => {
  const markup = renderToStaticMarkup(
    <PortalRouterFixture>
      <DashboardOverview locale="id" links={{ users: '/workspace/users?lang=id', settings: '/workspace/settings?lang=id' }} />
    </PortalRouterFixture>,
  );
  expect(markup).toContain('Pintasan');
  expect(markup).toContain('href="/workspace/users?lang=id"');
  expect(markup).toContain('href="/workspace/settings?lang=id"');
});
