export function portalHref(path: string, languageQuery: string): string {
  if (!languageQuery) return path;
  const [destination, hash] = path.split('#', 2);
  return destination + languageQuery + (hash ? `#${hash}` : '');
}
