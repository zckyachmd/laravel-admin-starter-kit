import { describe, expect, it } from 'vitest';

const modules = import.meta.glob<Record<string, unknown>>('../../src/locales/**/*.ts', { eager: true });

function leafTypes(input: unknown, path = ''): string[] {
  if (input === null || typeof input !== 'object') return [path + ':' + typeof input];
  return Object.entries(input).flatMap(([key, value]) => leafTypes(value, path ? path + '.' + key : key)).sort();
}

describe('feature dictionaries', () => {
  for (const [file, module] of Object.entries(modules)) {
    for (const [name, dictionary] of Object.entries(module)) {
      if (!name.endsWith('Copy')) continue;

      it(`${file} ${name} has the same localized keys in English and Indonesian`, () => {
        expect(dictionary).not.toBeNull();
        expect(Object.keys(dictionary as object).sort()).toEqual(['en', 'id']);
        const { en, id } = dictionary as Record<'en' | 'id', unknown>;
        expect(leafTypes(id)).toEqual(leafTypes(en));
      });
    }
  }
});
