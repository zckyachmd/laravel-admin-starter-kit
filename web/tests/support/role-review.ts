import { expect, type Page } from '../cross-app-test';

export async function reviewRole(page: Page, kind: 'create' | 'edit') {
  const draft = page.getByRole('region', { name: kind === 'create' ? 'Create role' : 'Edit role', exact: true });
  const review = kind === 'create' ? 'Review role' : 'Review changes';
  await draft.getByRole('button', { name: review, exact: true }).click();
  const modal = page.getByRole('dialog', { name: review, exact: true });
  await expect(modal).toBeVisible();
  return modal;
}

export async function approveRoleReview(page: Page, kind: 'create' | 'edit', password: string) {
  const review = await reviewRole(page, kind);
  await review.getByRole('button', { name: 'Continue to verify' }).click();
  const verify = page.getByRole('dialog', { name: 'Verify your identity' });
  await verify.getByLabel('Confirm your current password').fill(password);
  return verify;
}
