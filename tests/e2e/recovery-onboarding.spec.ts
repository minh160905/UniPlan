import { test, expect, write, course } from './fixtures';

test('new account can load sample data and reach calendar and exports', async ({ page, account }) => {
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Bắt đầu lập kế hoạch' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo học kỳ', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nạp bộ mẫu', exact: true }).click();
  await expect(page.getByText('Đã nạp học kỳ mẫu', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bắt đầu lập kế hoạch' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Lịch học tập', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lịch học tập', exact: true, level: 2 })).toBeVisible();
  await page.getByRole('button', { name: 'Hồ sơ & cài đặt', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Tải JSON' }).click();
  expect((await download).suggestedFilename()).toBe('uniplan.json');
});

test('trash restores an individual deadline and its checklist using the original link', async ({ page, app, account }) => {
  const { subject } = await course(page.request, app.origin);
  const deadline = await write(page.request, app.origin, '/deadlines', {
    subjectId: subject.id, title: 'Bài kiểm tra thùng rác', dueAt: '2027-01-07T09:00',
    checklist: [{ text: 'Bước đã làm', done: true }, { text: 'Bước tiếp theo', done: false }],
  });
  await page.goto('/deadlines/' + deadline.id);
  const detail = page.getByRole('dialog');
  page.once('dialog', warning => warning.accept());
  await detail.getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(detail).toHaveCount(0);
  expect((await page.request.get('/api/deadlines/' + deadline.id)).status()).toBe(404);
  await page.goto('/profile');
  const entry = page.getByRole('heading', { name: 'Thùng rác' }).locator('..');
  await expect(entry.getByText('Deadline · Bài kiểm tra thùng rác')).toBeVisible();
  page.once('dialog', warning => warning.accept());
  await entry.getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(entry.getByText('Thùng rác trống.', { exact: true })).toBeVisible();
  await page.goto('/deadlines/' + deadline.id);
  await expect(detail.getByRole('checkbox', { name: 'Bước đã làm' })).toBeChecked();
  await expect(detail.getByRole('checkbox', { name: 'Bước tiếp theo' })).not.toBeChecked();
});
