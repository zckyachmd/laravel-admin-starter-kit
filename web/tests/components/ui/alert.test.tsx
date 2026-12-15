import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';

test('exposes composable shadcn alert slots, tone, and an optional custom announcement', () => {
  const markup = renderToStaticMarkup(
    <Alert variant="success" role="status" className="custom-notice">
      <AlertTitle>Saved</AlertTitle><AlertDescription>Settings are current.</AlertDescription>
      <AlertAction><button>Close</button></AlertAction>
    </Alert>,
  );
  expect(markup).toContain('data-slot="alert" role="status"');
  expect(markup).toContain('portal-alert--success custom-notice');
  for (const slot of ['title', 'description', 'action']) expect(markup).toContain(`data-slot="alert-${slot}"`);
});
