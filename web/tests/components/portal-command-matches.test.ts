import { describe, expect, it } from 'vitest';
import { matchPortalCommands } from '@/components/portal-command-matches';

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
    expect(matchPortalCommands(sections, 'administrasi péngguna').matches.map((item) => item.name)).toEqual(['Akses peran', 'Daftar pengguna']);
    const result = matchPortalCommands(sections, 'izin').matches[0];
    expect(result?.trail).toEqual(['Administrasi', 'Pengguna', 'Akses peran']);
  });

  it('suggests only existing eligible destinations when there are no results', () => {
    const { matches, suggestions } = matchPortalCommands(sections, 'tagihan');
    expect(matches).toEqual([]);
    expect(suggestions.map(({ path }) => path)).toEqual(['/portal/dashboard', '/portal/users#roles']);
    expect(matchPortalCommands(sections, 'tagihan', '/portal/dashboard').suggestions.map(({ path }) => path)).toEqual(['/portal/users#roles', '/portal/users']);
    expect(matchPortalCommands(sections, '').matches).toHaveLength(3);
  });
});
