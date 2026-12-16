import { describe, expect, it } from 'vitest';
import { matchCommands } from '@/components/command-matches';

const sections = [
  { label: 'Ruang kerja', items: [{ name: 'Dasbor', path: '/portal/dashboard' }] },
  { label: 'Administrasi', items: [
    { name: 'Akses peran', group: 'Pengguna', path: '/portal/users#roles', keywords: ['izin'] },
    { name: 'Daftar pengguna', group: 'Pengguna', path: '/portal/users' },
    { name: 'Unsafe', path: '//outside.example' },
  ] },
];

describe('portal command menu', () => {
  it('matches normalized names, groups, and explicit local aliases', () => {
    expect(matchCommands(sections, 'administrasi péngguna').matches.map((item) => item.name)).toEqual(['Akses peran', 'Daftar pengguna']);
    const result = matchCommands(sections, 'izin').matches[0];
    expect(result?.trail).toEqual(['Administrasi', 'Pengguna', 'Akses peran']);
  });

  it('suggests only existing eligible destinations when there are no results', () => {
    const { matches, suggestions } = matchCommands(sections, 'tagihan');
    expect(matches).toEqual([]);
    expect(suggestions.map(({ path }) => path)).toEqual(['/portal/dashboard', '/portal/users#roles']);
    expect(matchCommands(sections, 'tagihan', '/portal/dashboard').suggestions.map(({ path }) => path)).toEqual(['/portal/users#roles', '/portal/users']);
    expect(matchCommands(sections, '').matches).toHaveLength(3);
  });
});
