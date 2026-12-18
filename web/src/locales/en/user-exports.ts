export const userExportsCopy = {
    menu: 'Export', csv: 'Export CSV', xlsx: 'Export XLSX',
    summary: (results: string, count: number) => results + (count === 1 ? ' matching account' : ' matching accounts'),
    queued: 'Export queued', queuedHint: 'Check your notifications when the file is ready.',
    requestFailed: 'Could not request the export', tooMany: 'Too many export requests. Try again shortly.',
    sessionChanged: 'Your session changed. Reopen the page and try again.',
    ready: 'User export ready', expired: 'The export file is no longer available', failed: 'Could not prepare the user export',
    empty: 'No users match these filters.', limit: 'Narrow your filters to 1,000 results or fewer.',
    unavailable: 'The selected export scope is no longer available.',
    expires: (at: string) => 'Available until ' + at,
    download: 'Download', downloadFailed: 'Could not download the export',
  } as const;
