import { test, expect, course, write } from './fixtures';

test('stale editor and checklist retain drafts, reject overwrite and reload only after confirmation', async ({ page, app, account }) => {
  const { subject } = await course(page.request, app.origin);
  const task = await write(page.request, app.origin, '/deadlines', { subjectId: subject.id, title: 'Original version', dueAt: '2027-01-01T23:59' });
  await page.goto('/deadlines/' + task.id);
  await page.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tiêu đề', exact: false }).fill('Draft in tab A');
  await write(page.request, app.origin, `/deadlines/${task.id}/checklist`, { checklist: [{ text: 'Original completed step', done: true }] }, 'PUT');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Bản ghi đã thay đổi');
  await expect(page.getByRole('textbox', { name: 'Tiêu đề', exact: false })).toHaveValue('Draft in tab A');
  expect((await (await page.request.get(app.origin + '/api/deadlines/' + task.id)).json()).progress).toBe(100);
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Tải bản mới', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Tiêu đề', exact: false })).toHaveValue('Draft in tab A');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Tải bản mới', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Tiêu đề', exact: false })).toHaveValue('Original version');
  await expect(page.getByLabel('Tiến độ (%)', { exact: true })).toHaveValue('100');
  await expect(page.getByLabel('Tiến độ (%)', { exact: true })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Tiêu đề', exact: false }).fill('Reviewed version');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByText('Tiến độ 100%', { exact: true })).toBeVisible();

  await page.getByRole('textbox', { name: 'Bước mới trong checklist' }).fill('Draft step A');
  await page.getByRole('button', { name: 'Thêm bước', exact: true }).click();
  await write(page.request, app.origin, `/deadlines/${task.id}/checklist`, { checklist: [{ text: 'Saved step B', done: false }] }, 'PUT');
  await page.clock.install(); await page.clock.runFor(120_500);
  await page.getByRole('button', { name: 'Lưu checklist', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Bản ghi đã thay đổi');
  await expect(page.getByRole('checkbox', { name: 'Draft step A', exact: true })).toBeVisible();
  const latest = await (await page.request.get(app.origin + '/api/deadlines/' + task.id)).json();
  expect(latest.checklist.map((step: { text: string }) => step.text)).toEqual(['Saved step B']);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Tải bản mới', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Saved step B', exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Draft step A', exact: true })).toHaveCount(0);
});

test('legacy file import rejects mismatched progress then accepts corrected history without data loss', async ({ page, app, account }) => {
  await page.goto('/profile');
  const original = '2026-11-30T23:59:00+07:00';
  const snapshot = {
    subjects: [{ id: 'old', name: 'Legacy Web', code: 'OLD' }],
    deadlines: [{ subject: 'old', title: 'Imported history', due: '2027-01-01T23:59', progress: 0, completedAt: original, checklist: [{ text: 'Done', done: true }] }],
  };
  const file = page.getByLabel('Bản sao lưu phiên bản cũ');
  await file.setInputFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) });
  await page.getByRole('button', { name: 'Nhập 1 deadline', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Deadline số 1');
  expect(await (await page.request.get(app.origin + '/api/imports')).json()).toEqual([]);
  snapshot.deadlines[0].progress = 100;
  await file.setInputFiles({ name: 'legacy-corrected.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) });
  await page.getByRole('button', { name: 'Nhập 1 deadline', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Đã nhập deadline');
  const task = (await (await page.request.get(app.origin + '/api/deadlines')).json())[0];
  await page.goto('/deadlines/' + task.id);
  await page.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tiêu đề', exact: false }).fill('Renamed imported history');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByText('Tiến độ 100%', { exact: true })).toBeVisible();
  const saved = await (await page.request.get(app.origin + '/api/deadlines/' + task.id)).json();
  expect(saved.completedAt).toBe(new Date(original).toISOString());
});
