import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Button } from '@/components/ui/button';

test('defaults to a native non-submitting button with the existing portal style', () => {
  expect(renderToStaticMarkup(<Button>Continue</Button>))
    .toBe('<button type="button" class="portal-button">Continue</button>');
});

test('preserves secondary styling and native submit and disabled semantics', () => {
  const markup = renderToStaticMarkup(
    <Button variant="secondary" className="w-full" type="submit" disabled aria-label="Check now">Check</Button>,
  );
  expect(markup).toContain('type="submit" class="portal-secondary w-full"');
  expect(markup).toContain('disabled="" aria-label="Check now"');
});
