import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { ProfilePanel } from '@/features/account/components/profile-panel';

test.each([
  ['en', 'Edit profile', 'Email address', 'Add photo'],
  ['id', 'Edit profil', 'Alamat email', 'Tambah foto'],
] as const)('renders compact identity summary and separate actions in %s', (locale, edit, email, photo) => {
  const identity = { id: 1, name: 'Example Admin', email: 'admin@example.test' };
  const markup = renderToStaticMarkup(<MemoryRouter>
    <ProfilePanel identity={identity} locale={locale} controlsDisabled={false} saving={false}
      updateIdentity={vi.fn()} avatarChanged={vi.fn()} expireSession={vi.fn()} runSave={async () => {}} />
  </MemoryRouter>);

  expect(markup).toContain(edit);
  expect(markup).toContain(email);
  expect(markup).toContain(photo);
  expect(markup).toContain('admin@example.test');
  expect(markup).not.toContain('type="submit"');
});
