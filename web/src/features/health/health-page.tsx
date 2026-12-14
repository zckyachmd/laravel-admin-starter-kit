import { useEffect, useState } from 'react';
import { readHealth } from './health-api';

export function HealthPage() {
  const [status, setStatus] = useState('Checking API…');

  useEffect(() => {
    const controller = new AbortController();
    readHealth(controller.signal)
      .then((healthy) => { if (!controller.signal.aborted) setStatus(healthy ? 'API online' : 'API unavailable'); })
      .catch(() => { if (!controller.signal.aborted) setStatus('API unavailable'); });
    return () => controller.abort();
  }, []);

  return (
    <main className="mx-auto max-w-2xl px-6 py-20">
      <p className="text-sm font-semibold tracking-wide text-teal-700 dark:text-teal-300">DEVELOPMENT BASELINE</p>
      <h1 className="mt-2 text-3xl font-bold">Laravel Portal Starter Kit</h1>
      <p className="mt-4">React and Laravel on one origin. Administrative features are not enabled yet.</p>
      <p className="mt-8 text-sm font-medium" role="status">{status}</p>
    </main>
  );
}
