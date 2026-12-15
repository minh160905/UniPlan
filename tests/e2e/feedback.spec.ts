import { test, expect, write, course, answer } from './fixtures';

test('a delete can be undone from its toast', async ({ page, app, account }) => {
  const { subject } = await course(page.request, app.origin);
  const task = await write(page.request, app.origin, '/deadlines', {
    subjectId: subject.id, title: 'Xóa nhầm', dueAt: '2027-01-07T09:00', checklist: [{ text: 'Bước một', done: true }],
  });
  await page.goto('/deadlines/' + task.id);
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa', exact: true }).click();
  await answer(page, true);
  await expect(page.getByRole('status')).toContainText('Đã xóa bản ghi');
  expect((await page.request.get('/api/deadlines/' + task.id)).status()).toBe(404);
  await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Đã khôi phục');
  await expect(page.getByRole('button', { name: /^Xóa nhầm/ })).toBeVisible();
  const restored = await (await page.request.get('/api/deadlines/' + task.id)).json();
  expect(restored.checklist).toEqual([{ text: 'Bước một', done: true }]);
  await page.mouse.move(5, 5);
  await expect(page.locator('.u435-t')).toHaveCount(0);
});

test('keyboard stays in the confirmation and Escape closes only the confirmation', async ({ page, app, account }) => {
  const { subject } = await course(page.request, app.origin);
  const task = await write(page.request, app.origin, '/deadlines', { subjectId: subject.id, title: 'Giữ lại', dueAt: '2027-01-07T09:00' });
  await page.goto('/deadlines/' + task.id);
  const detail = page.getByRole('dialog'), confirm = page.getByRole('alertdialog');
  const remove = detail.getByRole('button', { name: 'Xóa', exact: true });
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(confirm.getByRole('button', { name: 'Hủy' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(confirm.getByRole('button', { name: 'Xóa' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(confirm.getByRole('button', { name: 'Hủy' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(detail).toBeVisible();
  await expect(remove).toBeFocused();
  expect((await page.request.get('/api/deadlines/' + task.id)).status()).toBe(200);
});

test('finishing the checklist throws confetti once, and none with reduced motion', async ({ page, app, account }) => {
  const { subject } = await course(page.request, app.origin);
  const checklist = [{ text: 'Một', done: true }, { text: 'Hai', done: false }];
  const task = await write(page.request, app.origin, '/deadlines', { subjectId: subject.id, title: 'Sắp xong', dueAt: '2027-01-07T09:00', checklist });
  await page.goto('/deadlines/' + task.id);
  await page.getByRole('checkbox', { name: 'Hai' }).check();
  await expect(page.locator('.u093-cf')).toHaveCount(1);
  await expect(page.locator('.u093-cf')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.getByRole('checkbox', { name: 'Hai' }).check();
  await page.waitForTimeout(700);
  await expect(page.locator('.u093-cf')).toHaveCount(0);
});
