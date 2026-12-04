import { test, expect, write, course } from './fixtures';

test('auth validation, intended URL, logout and switching account isolate private data', async ({ page, app, account, browser }) => {
  await course(page.request, app.origin);
  const fresh = await browser.newContext();
  const anonymous = await fresh.newPage();
  try {
    await anonymous.goto(app.origin + '/subjects');
    await anonymous.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(anonymous.getByRole('alert').first()).toBeVisible();
    await anonymous.getByRole('textbox', { name: /^Email/ }).fill(account.email);
    await anonymous.getByLabel('Mật khẩu', { exact: false }).fill(account.password);
    await anonymous.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(anonymous).toHaveURL(/\/subjects$/);
    await expect(anonymous.getByRole('heading', { name: 'Lập trình Web', exact: true })).toBeVisible();
    await anonymous.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(anonymous).toHaveURL(/\/login$/);
    await anonymous.getByRole('button', { name: 'Đăng ký', exact: true }).click();
    await anonymous.getByLabel('Họ và tên', { exact: true }).fill('Tài khoản khác');
    await anonymous.getByLabel('Email', { exact: true }).fill('other-' + account.email);
    await anonymous.getByLabel('Mật khẩu', { exact: false }).fill(account.password);
    await anonymous.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
    await anonymous.getByRole('button', { name: 'Môn học', exact: true }).click();
    await expect(anonymous.getByText('Chưa có môn học phù hợp.', { exact: true })).toBeVisible();
    await expect(anonymous.getByRole('heading', { name: 'Lập trình Web', exact: true })).toHaveCount(0);
  } finally { await fresh.close(); }
});

test('deadline form, checklist, background refresh, status, duplicate and deep links', async ({ page, app, account }) => {
  const { semester } = await course(page.request, app.origin);
  await page.goto('/deadlines?semesterId=' + semester.id);
  await page.getByRole('button', { name: 'Thêm deadline', exact: true }).click();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Tiêu đề', exact: false }).fill('Bài báo cáo E2E');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /^Bài báo cáo E2E/ }).click();
  await expect(page).toHaveURL(/\/deadlines\/\d+/);
  const detailURL = page.url();
  const dialog = page.getByRole('dialog');
  for (const text of ['Viết báo cáo', 'Kiểm tra nội dung']) {
    await dialog.getByRole('textbox', { name: 'Bước mới trong checklist' }).fill(text);
    await dialog.getByRole('button', { name: 'Thêm bước', exact: true }).click();
  }
  await dialog.getByRole('checkbox', { name: 'Viết báo cáo' }).check();
  await page.clock.install();
  await page.clock.runFor(120_500);
  await expect(dialog.getByRole('checkbox', { name: 'Viết báo cáo' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Lưu checklist', exact: true }).click();
  await expect(dialog.getByText('Tiến độ 50%', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Đánh dấu hoàn thành', exact: true }).click();
  await expect(dialog.getByText('Tiến độ 100%', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Mở lại', exact: true }).click();
  await expect(dialog.getByText('Tiến độ 0%', { exact: true })).toBeVisible();
  await page.goBack(); await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goForward(); await expect(page.getByRole('dialog')).toBeVisible();
  await page.reload(); await expect(page.getByRole('dialog')).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'Viết báo cáo' })).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
  await expect(page.getByLabel('Tiến độ (%)', { exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(dialog.getByText('Tiến độ 0%', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Nhân bản', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Đã tạo bản sao');
  await page.goto('/#/deadlines/' + new URL(detailURL).pathname.split('/').at(-1));
  await expect(page).toHaveURL(/\/deadlines\/\d+$/);
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('filters survive reload, calendar/statistics update, export downloads and desktop themes', async ({ page, app, account }, info) => {
  const { subject } = await course(page.request, app.origin);
  const now = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  await write(page.request, app.origin, '/deadlines', { subjectId: subject.id, title: 'Deadline ưu tiên E2E', dueAt: now + 'T23:59', priority: 'high' });
  await write(page.request, app.origin, '/events', { subjectId: subject.id, title: 'Sự kiện E2E', kind: 'review', startAt: now + 'T09:00', endAt: now + 'T10:00' });
  await page.goto('/deadlines?priority=high&search=E2E');
  await expect(page.getByRole('combobox', { name: 'Ưu tiên', exact: true })).toHaveValue('high');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Tìm kiếm', exact: true })).toHaveValue('E2E');
  await expect(page.getByRole('button', { name: /^Deadline ưu tiên E2E/ })).toBeVisible();
  await page.goto('/calendar?view=list&date=' + now);
  await expect(page.getByRole('button', { name: /Sự kiện E2E/ })).toBeVisible();
  await page.goto('/statistics');
  await expect(page.getByRole('heading', { name: 'Tỷ lệ hoàn thành theo tuần' })).toBeVisible();
  await page.goto('/profile');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Tải JSON' }).click();
  expect((await download).suggestedFilename()).toBe('uniplan.json');
  await page.getByRole('combobox', { name: 'Giao diện', exact: true }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.locator('body').evaluate(el => getComputedStyle(el).fontFamily)).toContain('Open Sans');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await info.attach('desktop-dark', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'Chỉnh sửa hồ sơ', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Đóng', exact: true })).toBeFocused();
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Chỉnh sửa hồ sơ', exact: true })).toBeFocused();
});

test('profile password rotation preserves forms on failure and obtains a new CSRF token', async ({ page, app, account }) => {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mật khẩu hiện tại', { exact: true }).fill('incorrect-password');
  await dialog.getByLabel('Mật khẩu mới', { exact: true }).fill('New-e2e-password-2026!');
  await dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Mật khẩu hiện tại không đúng.');
  await expect(dialog.getByLabel('Mật khẩu mới', { exact: true })).toHaveValue('New-e2e-password-2026!');
  await dialog.getByLabel('Mật khẩu hiện tại', { exact: true }).fill(account.password);
  await dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Giao diện', exact: true }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Mật khẩu', { exact: false }).fill('New-e2e-password-2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng xuất', exact: true })).toBeVisible();
});
