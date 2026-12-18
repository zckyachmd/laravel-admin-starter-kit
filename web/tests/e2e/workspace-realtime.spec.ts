import { fixtureId } from '../support/fixture-id';
import { expect, test, type WebSocketRoute } from '../cross-app-test';

for (const rapid of [false, true]) {
  test(`team switching keeps one socket and independent session revocation (rapid: ${rapid})`, async ({ page }) => {
    const session = 'private-portal.session.fixture';
    const design = `private-portal.inbox.${fixtureId(73)}.team.${fixtureId(11)}`;
    const support = `private-portal.inbox.${fixtureId(73)}.team.${fixtureId(12)}`;
    const teams = [{ id: fixtureId(11), name: 'Design' }, { id: fixtureId(12), name: 'Support' }];
    let activeTeam = teams[0]!;
    let signedIn = true;
    const sockets: WebSocketRoute[] = [];
    const joined = new Set<string>();
    const joins: string[] = [];
    const departed: string[] = [];
    let sessionAuthorizations = 0;
    let designAuthorizations = 0;
    let supportAuthorizations = 0;
    let releaseSupport: () => void = () => {};
    const supportCanRespond = new Promise<void>((resolve) => { releaseSupport = resolve; });

    await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ json: {
      data: { portal_prefix: '', password_recovery: 'off', passkey_sign_in: false, realtime: { key: 'fixture_realtime_02', path: '/realtime' } },
    } }));
    await page.route('**/api/v1/auth/session', (route) => signedIn ? route.fulfill({ json: {
      data: { id: fixtureId(73), name: 'Realtime Fixture', email: 'socket@example.test', teams,
        active_team_id: activeTeam.id, active_team_name: activeTeam.name, realtime_session_channel: session },
      meta: { account_preferences: { locale: 'en', theme: 'system', timezone: 'UTC' } },
    } }) : route.fulfill({ status: 401, json: {} }));
    await page.route('**/api/v1/auth/team', (route) => {
      const { team_id } = route.request().postDataJSON() as { team_id: string };
      activeTeam = teams.find(({ id }) => id === team_id)!;
      return route.fulfill({ json: { data: { active_team_id: activeTeam.id, active_team_name: activeTeam.name } } });
    });
    await page.route(/\/api\/v1\/teams\/[0-9a-f-]+\/notifications$/, (route) =>
      route.fulfill({ json: { data: [], meta: { unread_count: 0 } } }));
    await page.route('**/api/v1/auth/session/broadcast-auth', (route) => {
      sessionAuthorizations++;
      expect(route.request().postDataJSON()).toEqual({ socket_id: '3.1', channel_name: session });
      return route.fulfill({ json: { auth: 'fixture:session' } });
    });
    await page.route(/\/api\/v1\/teams\/[0-9a-f-]+\/notifications\/broadcast-auth$/, async (route) => {
      const isSupport = route.request().url().includes(`/${fixtureId(12)}/`);
      if (isSupport) supportAuthorizations++;
      else designAuthorizations++;
      expect(route.request().postDataJSON()).toEqual({ socket_id: '3.1', channel_name: isSupport ? support : design });
      if (!isSupport) return route.fulfill({ json: { auth: 'fixture:inbox' } });
      if (rapid) await supportCanRespond;
      return route.fulfill({ status: 403, json: {} });
    });
    await page.routeWebSocket(/\/realtime\/app\/fixture_realtime_02\?/, (socket) => {
      sockets.push(socket);
      socket.onMessage((raw) => {
        const message = JSON.parse(String(raw));
        const channel = message.data?.channel;
        if (message.event === 'pusher:unsubscribe') {
          departed.push(channel);
          joined.delete(channel);
        } else if (message.event === 'pusher:subscribe') {
          if (!joined.has(channel) && joined.size >= 2) {
            socket.send(JSON.stringify({ event: 'subscription_error', channel, data: { type: 'LimitReached' } }));
            return;
          }
          joins.push(channel);
          joined.add(channel);
          socket.send(JSON.stringify({ event: 'pusher_internal:subscription_succeeded', channel, data: '{}' }));
        }
      });
      socket.send(JSON.stringify({ event: 'pusher:connection_established', data: JSON.stringify({ socket_id: '3.1', activity_timeout: 120 }) }));
    });

    await page.setViewportSize({ width: 1440, height: 860 });
    await page.goto('/dashboard?lang=en');
    await expect.poll(() => [...joined].sort()).toEqual([design, session].sort());
    const service = page.getByRole('contentinfo').locator('.portal-service-status');
    await expect(service).toHaveAttribute('data-service-status', 'connected');
    await page.getByRole('button', { name: 'Switch team: Design' }).click();
    await page.getByRole('dialog', { name: 'Choose team' }).getByRole('button').filter({ has: page.getByText('Support', { exact: true }) }).click();
    await expect(page.getByRole('button', { name: 'Switch team: Support' })).toBeVisible();
    await expect.poll(() => supportAuthorizations).toBe(1);
    await expect(service).toHaveAttribute('data-service-status', rapid ? 'checking' : 'degraded');
    expect(sockets).toHaveLength(1);
    expect(sessionAuthorizations).toBe(1);
    expect(joins.filter((name) => name === session)).toHaveLength(1);
    expect(departed).toEqual([design]);
    expect([...joined]).toEqual([session]);

    await page.getByRole('button', { name: 'Switch team: Support' }).click();
    await page.getByRole('dialog', { name: 'Choose team' }).getByRole('button').filter({ has: page.getByText('Design', { exact: true }) }).click();
    await expect.poll(() => [...joined].sort()).toEqual([design, session].sort());
    releaseSupport();
    await expect(service).toHaveAttribute('data-service-status', 'connected');
    expect(designAuthorizations).toBe(2);
    expect(supportAuthorizations).toBe(1);
    expect(joins.filter((name) => name === design)).toHaveLength(2);
    expect(joins.filter((name) => name === session)).toHaveLength(1);
    expect(sessionAuthorizations).toBe(1);
    expect(sockets).toHaveLength(1);

    signedIn = false;
    sockets[0]!.send(JSON.stringify({ event: 'session.revoked', channel: session, data: '{}' }));
    await expect(page).toHaveURL(/\/login/);
  });
}
