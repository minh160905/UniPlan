import { test, expect } from '@playwright/test';
import { reviewServer } from './server.mjs';

test('verify email and set a new password through delivered links', async ({ page }) => {
  const messages: { to: string; text: string }[] = [];
  const mailOrigin = 'https://uniplan.example.test';
  const app = await reviewServer({
    accountMail: { origin: mailOrigin, send: async (message: { to: string; text: string }) => { messages.push(message); } },
  });
  const email = 'desktop@example.test';
  async function deliveredLink(index: number) {
    await expect.poll(() => messages[index]?.to).toBe(email);
    return messages[index].text.match(/https:\/\/uniplan\.example\.test\/\S+/)![0].replace(mailOrigin, app.origin);
  }
  try {
    await page.goto(app.origin + '/register');
    await page.getByLabel('Họ và tên').fill('Người thử email');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: false }).fill('Old-password-2028!');
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await expect(page).toHaveURL(/dashboard/);
    await page.goto(await deliveredLink(0));
    await page.getByRole('button', { name: 'Xác nhận email' }).click();
    await expect(page.getByRole('status')).toContainText('Đã xác nhận email');
    await page.getByRole('link', { name: 'Về hồ sơ' }).click();
    await expect(page.getByText('Email đã xác minh', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await page.getByRole('link', { name: 'Quên mật khẩu?' }).click();
    const recovery = page.getByRole('main').filter({ has: page.getByRole('heading', { name: 'Quên mật khẩu', exact: true }) });
    await recovery.getByLabel('Email', { exact: true }).fill(email);
    await recovery.getByRole('button', { name: 'Gửi hướng dẫn' }).click();
    await expect(recovery.getByRole('status')).toContainText('Nếu email này đủ điều kiện');
    await page.goto(await deliveredLink(1));
    await page.getByLabel('Mật khẩu mới', { exact: true }).fill('New-password-2028!');
    await page.getByLabel('Nhập lại mật khẩu mới').fill('New-password-2028!');
    await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
    await expect(page.getByRole('status')).toContainText('Đã đổi mật khẩu');
    await page.getByRole('link', { name: 'Về trang đăng nhập' }).click();
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: false }).fill('New-password-2028!');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(/dashboard/);
  } finally { await app.close(); }
});
