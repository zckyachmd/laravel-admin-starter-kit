import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { Workspace } from './workspace';

test.each([
  ['en', 'Display name', 'Email address', 'Save display name'],
  ['id', 'Nama tampilan', 'Alamat email', 'Simpan nama tampilan'],
] as const)('renders the labeled profile controls on the Dashboard in %s', (locale, name, email, save) => {
  const identity = { id: 1, name: 'Example Admin', email: 'admin@example.test' };
  const markup = renderToStaticMarkup(
    <Workspace identity={identity} locale={locale} busy={false}
      signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} />,
  );

  expect(markup).toContain(`<label class="admin-field"><span>${name}</span><input`);
  expect(markup).toContain(`<label class="admin-field"><span>${email}</span><input`);
  expect(markup).toMatch(/<input[^>]+type="email"[^>]+readOnly=""[^>]+value="admin@example.test"/);
  expect(markup).toContain(`type="submit">${save}</button>`);
});
