import { useId, type ReactNode } from 'react';

export function InlineConfirmation({ prompt, children }: { prompt: string; children: ReactNode }) {
  const promptId = useId();
  return (
    <div className="mt-2" role="group" aria-labelledby={promptId}>
      <p id={promptId}>{prompt}</p>
      {children}
    </div>
  );
}
