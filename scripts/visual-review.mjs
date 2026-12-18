import { chromium } from '@playwright/test';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { reviewServer, write } from '../tests/e2e/server.mjs';

const mode = process.argv[2];
if (!['baseline', 'compare'].includes(mode)) throw new Error('Use baseline or compare');
const folder = resolve('data/m5-' + mode);
await mkdir(folder, { recursive: true });
const app = await reviewServer();
let browser;
const results = {};
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  async function capture(name, url, ready) {
    await page.goto(app.origin + url);
    await page.getByText(ready, { exact: true }).first().waitFor();
    await page.waitForFunction(() => !document.querySelector('.page-wrap')?.innerText.includes('Đang tải…'));
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: resolve(folder, name + '.png'), animations: 'disabled' });
    results[name] = await page.evaluate(() => [...document.querySelectorAll('body *')]
      .filter(el => el instanceof HTMLElement && el.getClientRects().length && !['SCRIPT', 'STYLE'].includes(el.tagName))
      .map(el => {
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        return { tag: el.tagName, text: [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(),
          rect: [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10),
          style: [s.display, s.fontFamily, s.fontSize, s.fontWeight, s.lineHeight, s.color, s.backgroundColor, s.borderRadius, s.padding, s.gap, s.boxSizing] };
      }));
  }
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await capture('login-' + size.width, '/login', 'Tiếp tục với học kỳ đang học của bạn.');
    await capture('register-' + size.width, '/register', 'Đăng ký tài khoản');
  }
  await write(page.request, app.origin, '/auth/register', { name: 'Kiểm thử giao diện', email: 'visual@example.test', password: 'visual-review-password', program: 'Công nghệ thông tin' });
  await write(page.request, app.origin, '/imports/demo');
  for (const theme of ['light', 'dark']) {
    await write(page.request, app.origin, '/users/me', { theme }, 'PATCH');
    for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(size);
      const routes = [
        ['dashboard', 'Nên làm tiếp'], ['deadlines', 'Thêm deadline'],
        ['subjects', 'Thêm môn học'], ['semesters', 'Tạo học kỳ'],
        ['calendar', 'Thêm sự kiện'], ['statistics', 'Tỷ lệ hoàn thành theo tuần'], ['profile', 'Chỉnh sửa hồ sơ'],
      ];
      for (const [route, ready] of routes) await capture(`${theme}-${route}-${size.width}`, '/' + route, ready);
      await page.getByRole('button', { name: 'Chỉnh sửa hồ sơ', exact: true }).click();
      await page.getByRole('dialog').waitFor();
      await page.screenshot({ path: resolve(folder, `${theme}-modal-${size.width}.png`), animations: 'disabled' });
    }
  }
  await writeFile(resolve(folder, 'metrics.json'), JSON.stringify(results));
  if (mode === 'compare') {
    const baseline = JSON.parse(await readFile('data/m5-baseline/metrics.json', 'utf8'));
    const differences = [];
    for (const [name, rows] of Object.entries(results)) {
      const before = baseline[name];
      if (before.length !== rows.length) differences.push({ name, nodes: [before.length, rows.length] });
      for (let i = 0; i < Math.min(before.length, rows.length); i++)
        if (JSON.stringify(before[i]) !== JSON.stringify(rows[i])) differences.push({ name, node: i, before: before[i], after: rows[i] });
    }
    await writeFile(resolve(folder, 'differences.json'), JSON.stringify(differences, null, 2));
    console.log(JSON.stringify({ pages: Object.keys(results).length, differences: differences.length, report: 'data/m5-compare/differences.json' }));
    if (differences.length) process.exitCode = 1;
  } else console.log('Saved desktop baseline: ' + Object.keys(results).length + ' pages plus modal screenshots.');
} finally {
  await browser?.close();
  await app.close();
}
