import type { ReactNode } from 'react';

export type PortalCommandSection = {
  label: string;
  items: { name: string; path: string; group?: string; icon?: ReactNode; keywords?: readonly string[] }[];
};

function normalize(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function matchPortalCommands(sections: PortalCommandSection[], query: string, currentPath?: string) {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const eligible = sections.flatMap(({ label, items }) => items.flatMap((item) => {
    if (!item.path.startsWith('/') || item.path.startsWith('//') || item.path.includes('\\') || seen.has(item.path)) return [];
    seen.add(item.path);
    return [{ ...item, trail: [...new Set([label, item.group, item.name].filter((part): part is string => Boolean(part)))] }];
  }));
  const matches = eligible.filter(({ trail, keywords }) => {
    const value = normalize([...trail, ...(keywords ?? [])].join(' '));
    return tokens.every((token) => value.includes(token));
  });
  return { matches, suggestions: matches.length ? [] : eligible.filter(({ path }) => path !== currentPath).slice(0, 2) };
}
