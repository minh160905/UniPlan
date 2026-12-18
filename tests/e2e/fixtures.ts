import { test as base, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { reviewServer, write } from './server.mjs';

type ReviewApp = Awaited<ReturnType<typeof reviewServer>>;
interface Account { name: string; email: string; password: string }
export const test = base.extend<{ account: Account }, { app: ReviewApp }>({
  app: [async ({}, use) => {
    const app = await reviewServer();
    try { await use(app); } finally { await app.close(); }
  }, { scope: 'worker' }],
  baseURL: async ({ app }, use) => { await use(app.origin); },
  account: async ({ page, app }, use) => {
    const account = { name: 'Người kiểm thử', email: `e2e-${randomUUID()}@example.test`, password: 'UniPlan-e2e-password-2026!' };
    await write(page.request, app.origin, '/auth/register', account);
    await use(account);
  },
});
export { expect, write };
export async function course(request: Parameters<typeof write>[0], origin: string) {
  const semester = await write(request, origin, '/semesters', { name: 'Học kỳ E2E', start: '2026-01-01', end: '2027-12-31', state: 'current' });
  const subject = await write(request, origin, '/subjects', { semesterId: semester.id, name: 'Lập trình Web', code: 'WEB', slots: [{ weekday: 1, start: '07:30', end: '09:30', delivery: 'campus', location: 'A101' }] });
  return { semester, subject };
}

/** Answers the in-page confirmation and waits until it has left the screen. */
export async function answer(page: Page, accept: boolean) {
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByRole('button', { name: 'Hủy', exact: true })).toBeFocused();
  await dialog.locator(accept ? '.u436-ok' : '.u436-no').click();
  await expect(dialog).toHaveCount(0);
}
