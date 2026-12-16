import { describe, expect, it } from 'vitest';

const english = import.meta.glob<Record<string, unknown>>('../../src/locales/en/*.ts', { eager: true });
const indonesian = import.meta.glob<Record<string, unknown>>('../../src/locales/id/*.ts', { eager: true });
const selectors = import.meta.glob<Record<string, unknown>>('../../src/locales/*.ts', { eager: true });

function shape(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(shape);
  if (input === null || typeof input !== 'object') return typeof input;
  return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, shape(value)]));
}

describe('feature dictionaries', () => {
  it('keeps the same feature files in both languages', () => {
    expect(Object.keys(english).map((file) => file.split('/').at(-1)).sort())
      .toEqual(Object.keys(indonesian).map((file) => file.split('/').at(-1)).sort());
  });

  for (const [file, en] of Object.entries(english)) {
    const idFile = file.replace('/en/', '/id/');
    const feature = file.split('/').at(-1);
    const id = indonesian[idFile];

    it(`${feature} has matching keys, arrays and function leaves`, () => {
      expect(shape(id)).toEqual(shape(en));
    });

    if (feature === 'language.ts') continue; // Autonyms use the common language selector.
    it(`${feature} selects the exact language exports`, () => {
      const selector = selectors[file.replace('/en/', '/')];
      for (const [name, value] of Object.entries(en)) {
        expect(selector?.[name]).toEqual({ en: value, id: id?.[name] });
      }
    });
  }
});
