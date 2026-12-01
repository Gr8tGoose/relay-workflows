import { test, expect } from '@playwright/test';
test('local AI plans a real request; reviewer edits, approves, completes, and reloads it', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Good work starts here.' })).toBeVisible();
  await page.getByRole('button', { name: 'New workflow' }).first().click();
  await page
    .getByLabel('Your request')
    .fill(
      'Riley will prepare a release checklist by Friday. Morgan will test the signup form by Thursday. The final launch approver has not been confirmed yet.',
    );
  await page.getByRole('button', { name: 'Build my plan' }).click();
  await expect(page.getByRole('heading', { name: 'Review the plan' })).toBeVisible({
    timeout: 180000,
  });
  await expect(page.locator('.task-meta').filter({ hasText: 'Riley' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Edit plan' }).click();
  await page.getByLabel('Workflow title', { exact: true }).fill('Release readiness');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit plan' })).toBeVisible();
  const unresolved = page.getByRole('checkbox');
  if (await unresolved.count()) await unresolved.check();
  await page.getByRole('button', { name: 'Approve & create tasks' }).click();
  await expect(page.getByRole('heading', { name: 'Action plan' })).toBeVisible();
  const complete = page.getByRole('button', { name: /^Complete / });
  const taskCount = await complete.count();
  expect(taskCount).toBeGreaterThan(0);
  for (let i = 0; i < taskCount; i++) {
    await page
      .getByRole('button', { name: /^Complete / })
      .first()
      .click();
    await expect(page.getByRole('button', { name: /^Reopen / })).toHaveCount(i + 1);
  }
  await expect(page.locator('.detail-heading .pill')).toHaveText('Completed');
  await page.reload();
  await expect(page.getByRole('button', { name: /Release readiness/ })).toBeVisible();
  await page.getByRole('button', { name: /Release readiness/ }).click();
  await expect(page.locator('.detail-heading .pill')).toHaveText('Completed');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'docs/workflow.png', fullPage: true });
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'docs/overview.png', fullPage: true });
});
test('mobile workspace has no horizontal overflow and intake stays usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Good work starts here.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByRole('button', { name: 'New workflow' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Onboard a teammate' }).click();

  expect(await page.getByLabel('Your request').inputValue()).toContain('Jordan');
  await page.screenshot({ path: 'docs/mobile.png', fullPage: false });
});
