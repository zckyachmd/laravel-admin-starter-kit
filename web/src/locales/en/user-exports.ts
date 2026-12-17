export const userExportsCopy = {
    menu: 'Export', csv: 'Export CSV', xlsx: 'Export XLSX',
    summary: (results: string | undefined, filters: string) => [
      results && results + (results === '1' ? ' result' : ' results'), filters + (filters === '1' ? ' active filter' : ' active filters'),
    ].filter(Boolean).join(' · '),
    queued: 'Export queued', queuedHint: 'Check your notifications when the file is ready.',
    requestFailed: 'Could not request the export', tooMany: 'Too many export requests. Try again shortly.',
    sessionChanged: 'Your session changed. Reopen the page and try again.',
    ready: 'User export ready', expired: 'User export expired', failed: 'Could not prepare the user export',
    empty: 'No users match these filters.', limit: 'Narrow your filters to 1,000 results or fewer.',
    unavailable: 'The selected export scope is no longer available.',
    expires: (at: string) => 'Available until ' + at,
    download: 'Download', downloadFailed: 'Could not download the export',
  } as const;
