import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../../shared/api/client';
import { applyUserImport, previewUserImport } from './user-import-preview-api';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function csrf() {
  const get = vi.spyOn(api, 'GET').mockImplementation(async () => ({
    response: new Response(null, { status: 204 }),
  }) as never);
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=synthetic%3D' });
  return get;
}

test('sends a browser-managed multipart body with CSRF and returns only the preview', async () => {
  const get = csrf();
  const row = { line: 2, data: { name: 'Ayu', email: 'ayu@example.test' }, errors: [] };
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [row] }));
  vi.stubGlobal('fetch', request);
  const file = new File(['name,email\nAyu,ayu@example.test\n'], 'users.csv', { type: 'text/csv' });
  const signal = new AbortController().signal;

  await expect(previewUserImport(file, signal)).resolves.toEqual([row]);
  expect(get).toHaveBeenCalledWith('/api/v1/auth/csrf', { signal });
  const [url, options] = request.mock.calls[0] ?? [];
  expect(url).toBe('/api/v1/admin/users/import/preview');
  expect(options).toMatchObject({
    signal, method: 'POST', credentials: 'same-origin',
    headers: { Accept: 'application/json', 'X-XSRF-TOKEN': 'synthetic=' },
  });
  expect(options?.headers).not.toHaveProperty('Content-Type');
  expect((options?.body as FormData).get('file')).toBe(file);
});

test('preserves the file-specific validation message', async () => {
  csrf();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    message: 'Invalid file.',
    errors: { file: ['The first line must be name,email.'] },
  }, { status: 422 })));

  await expect(previewUserImport(new File([], 'users.csv'), new AbortController().signal))
    .rejects.toThrow('The first line must be name,email.');
});

test('applies the selected file with the create-only confirmation and explicit CSRF', async () => {
  csrf();
  const outcome = {
    batch_id: 3, counts: { created: 0, skipped: 1, rejected: 0 },
    data: [{ line: 2, status: 'skipped', reasons: ['registered_email'] }],
  };
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(outcome));
  vi.stubGlobal('fetch', request);
  const file = new File(['name,email\nAyu,ayu@example.test\n'], 'users.csv');
  const signal = new AbortController().signal;

  await expect(applyUserImport(file, signal)).resolves.toEqual(outcome);
  const [url, options] = request.mock.calls[0] ?? [];
  expect(url).toBe('/api/v1/admin/users/import/apply');
  expect(options).toMatchObject({
    signal, method: 'POST', credentials: 'same-origin',
    headers: { Accept: 'application/json', 'X-XSRF-TOKEN': 'synthetic=' },
  });
  expect((options?.body as FormData).get('confirmation')).toBe('create-only');
  expect((options?.body as FormData).get('file')).toBe(file);
});
