export type PortalCommandSection = {
  label: string;
  items: { name: string; path: string; group?: string; keywords?: readonly string[] }[];
};

function normalize(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function matchPortalCommands(sections: PortalCommandSection[], query: string) {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const eligible = sections.flatMap(({ label, items }) => items.flatMap((item) => {
    if (!item.path.startsWith('/') || item.path.startsWith('//') || seen.has(item.path)) return [];
    seen.add(item.path);
    return [{ ...item, trail: [...new Set([label, item.group, item.name].filter((part): part is string => Boolean(part)))] }];
  }));
  const matches = eligible.filter(({ trail, keywords }) => {
    const value = normalize([...trail, ...(keywords ?? [])].join(' '));
    return tokens.every((token) => value.includes(token));
  });
  return { matches, suggestions: matches.length ? [] : eligible.slice(0, 2) };
}
