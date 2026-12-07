import { test, expect, course, write } from './fixtures';

test('calendar cancels one class, creates a makeup and restores the weekly occurrence', async ({ page, app, account }) => {
  const { subject } = await course(page.request, app.origin);
  await write(page.request, app.origin, '/events', {
    subjectId: subject.id, title: 'Ôn tập', kind: 'review',
    startAt: '2026-12-08T08:00', endAt: '2026-12-08T09:00',
  });
  await page.goto('/calendar?view=list&date=2026-12-07');
  const origin = page.getByRole('button', { name: /07\/12.*Lập trình Web/ });
  const dialog = page.getByRole('dialog');
  const action = dialog.getByLabel('Thay đổi cho buổi này');
  const save = dialog.getByRole('button', { name: 'Lưu thay đổi buổi này' });
  await origin.click();
  await action.selectOption('cancel');
  await save.click();
  await expect(origin).toContainText('Nghỉ học');
  await expect(page.getByRole('button', { name: /14\/12.*Lập trình Web/ })).not.toContainText('Nghỉ học');
  await origin.click();
  await action.selectOption('makeup');
  await dialog.getByLabel('Ngày học').fill('2026-12-08');
  await dialog.getByLabel('Địa điểm').fill('Phòng B');
  const conflict = page.waitForEvent('dialog');
  const firstSave = save.click();
  const warning = await conflict;
  expect(warning.message()).toContain('Ôn tập');
  await warning.dismiss();
  await firstSave;
  await expect(origin).toContainText('Nghỉ học');
  page.once('dialog', warning => warning.accept());
  await save.click();
  const makeup = page.getByRole('button', { name: /08\/12.*Lập trình Web.*Học bù/ });
  await expect(makeup).toBeVisible();
  await expect(origin).toHaveCount(0);
  await page.reload();
  await makeup.click();
  await expect(dialog.getByText('Phòng B', { exact: true })).toBeVisible();
  await action.selectOption('reset');
  await save.click();
  await expect(origin).toBeVisible();
  await expect(makeup).toHaveCount(0);
});
