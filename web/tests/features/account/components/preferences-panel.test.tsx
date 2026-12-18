import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { PreferencesPanel } from '@/features/account/components/preferences-panel';

const panelProps = { clearOverride: vi.fn(), controlsDisabled: false, runSave: vi.fn() };
const actions = { themeAnimating: false, themeSaving: false, coolingDown: false, selectTheme: vi.fn(), save: vi.fn(), retry: vi.fn() };

test('shows localized and labeled controls with the saved language and theme independent of the URL language', () => {
  const markup = renderToStaticMarkup(
    <PreferencesPanel {...panelProps} locale="id" override="id"
      state={{ ...actions, preferences: { locale: 'en', theme: 'dark' }, theme: 'dark', loadError: undefined }} />,
  );
  expect(markup).toContain('>Bahasa</strong>');
  expect(markup).toContain('data-slot="select-trigger"');
  expect(markup).toContain('role="combobox"');
  expect(markup).toContain('>English</span>');
  expect(markup).toMatch(/type="radio"[^>]+checked=""[^>]+value="dark"|type="radio"[^>]+value="dark"[^>]+checked=""/);
  expect(markup).toContain('Simpan preferensi');
  expect(markup).toContain('Kurangi animasi');
  expect(markup).toContain('role="switch"');
  expect(markup).toContain('Default aplikasi');
});

test('offers a retry and announces a load failure before showing any save controls', () => {
  const markup = renderToStaticMarkup(
    <PreferencesPanel {...panelProps} locale="en"
      state={{ ...actions, preferences: undefined, theme: undefined, loadError: 'checkFailed' }} />,
  );
  expect(markup).toContain('role="alert"');
  expect(markup).toContain('We couldn’t load your preferences.');
  expect(markup).toContain('Retry loading preferences');
  expect(markup).not.toContain('<select');
});
