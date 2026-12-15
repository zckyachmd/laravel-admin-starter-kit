import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { ProfilePanel } from '@/features/account/components/profile-panel';

test.each([
  ['en', 'Display name', 'Email address', 'Save display name'],
  ['id', 'Nama tampilan', 'Alamat email', 'Simpan nama tampilan'],
] as const)('renders the labeled profile controls in %s', (locale, name, email, save) => {
  const identity = { id: 1, name: 'Example Admin', email: 'admin@example.test' };
  const markup = renderToStaticMarkup(
    <ProfilePanel identity={identity} locale={locale} controlsDisabled={false} saving={false}
      updateIdentity={vi.fn()} expireSession={vi.fn()} runSave={async () => {}} />,
  );

  expect(markup).toContain(`<label class="portal-field"><span>${name}</span><input`);
  expect(markup).toContain(`<label class="portal-field"><span>${email}</span><input`);
  expect(markup).toMatch(/<input[^>]+type="email"[^>]+readOnly=""[^>]+value="admin@example.test"/);
  expect(markup).toContain(`type="submit">${save}</button>`);
});
