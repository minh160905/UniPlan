import { test, expect } from '@playwright/test';
import { reviewServer, write } from './server.mjs';

// Simulated Google transport only in this dedicated test server. Production uses Google's JWT verifier.
test('Google sign-in, linking existing email and subsequent login preserve the account and return URL', async ({ page }) => {
  const app = await reviewServer({
    googleClientId: 'e2e.apps.googleusercontent.com',
    googleVerifier: async (credential: string) => JSON.parse(credential),
  });
  try {
    await page.route('https://accounts.google.com/gsi/client*', route => route.fulfill({ contentType: 'application/javascript', body: `
      let config;
      window.google = { accounts: { id: {
        initialize: options => { config = options; },
        renderButton: parent => {
          const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Google test account';
          button.onclick = () => config.callback({ credential: JSON.stringify({
            sub: 'google-e2e-user', email: 'google-e2e@example.test', name: 'Google E2E', email_verified: true,
            iss: 'https://accounts.google.com', aud: config.client_id, nonce: config.nonce, exp: Date.now() / 1000 + 600
          }) }); parent.append(button);
        }
      } } };
    ` }));
    await page.goto(app.origin + '/subjects');
    await page.getByRole('button', { name: 'Google test account' }).click();
    await expect(page).toHaveURL(app.origin + '/subjects');
    await page.getByRole('button', { name: 'Hồ sơ cá nhân', exact: true }).click();
    await expect(page.getByText('Đã liên kết tài khoản Google', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đổi mật khẩu', exact: true })).toHaveCount(0);
    const profile = await (await page.request.get(app.origin + '/api/users/me')).json();
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await page.getByRole('button', { name: 'Google test account' }).click();
    await expect(page.getByRole('button', { name: 'Đăng xuất', exact: true })).toBeVisible();
    expect((await (await page.request.get(app.origin + '/api/users/me')).json()).id).toBe(profile.id);
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();

    // A different Google identity with an existing local email must link explicitly.
    await page.unroute('https://accounts.google.com/gsi/client*');
    await page.route('https://accounts.google.com/gsi/client*', route => route.fulfill({ contentType: 'application/javascript', body: `
      let config;
      window.google = { accounts: { id: { initialize: options => { config = options; }, renderButton: parent => {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Google local identity';
        button.onclick = () => config.callback({credential:JSON.stringify({sub:'google-local-e2e',email:'local-e2e@example.test',email_verified:true,iss:'https://accounts.google.com',aud:config.client_id,nonce:config.nonce,exp:Date.now()/1000+600})});parent.append(button);
      } } } };
    ` }));
    await write(page.request, app.origin, '/auth/register', { name: 'Local E2E', email: 'local-e2e@example.test', password: 'Local-e2e-password-2026!' });
    await write(page.request, app.origin, '/auth/logout', {});
    await page.reload();
    await page.getByRole('button', { name: 'Google local identity' }).click();
    await expect(page.getByRole('alert')).toContainText('Hãy đăng nhập bằng mật khẩu');
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill('local-e2e@example.test');
    await page.getByLabel('Mật khẩu', { exact: false }).fill('Local-e2e-password-2026!');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.getByRole('button', { name: 'Hồ sơ cá nhân', exact: true }).click();
    await page.getByRole('button', { name: 'Google local identity' }).click();
    await expect(page.getByText('Đã liên kết tài khoản Google', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đổi mật khẩu', exact: true })).toBeVisible();
  } finally { await app.close(); }
});
