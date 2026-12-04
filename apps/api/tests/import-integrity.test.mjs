import assert from 'node:assert/strict';
import { test } from 'vitest';
import { start } from './http.mjs';
const subjects = [{ id: 'old', code: 'OLD', name: 'Legacy course' }];
const row = overrides => ({ title: 'Legacy task', subject: 'old', due: '2027-01-01T23:59', progress: 50, checklist: [{ text: 'A', done: true }, { text: 'B', done: false }], ...overrides });
test('legacy import rejects inconsistent checklist/history before writing and allows corrected retry', async () => {
  const app = await start(); const a = app.client();
  try {
    await a('/auth/register', 'POST', { name: 'Import', email: 'import@example.test', password: 'Import-password-2026!' });
    for (const invalid of [
      row({ progress: 0 }),
      row({ progress: 100, checklist: [{ text: 'A', done: true }] }),
      row({ completedAt: '2026-12-01T12:00:00+07:00' }),
      row({ checklist: Array.from({ length: 51 }, (_, i) => ({ text: String(i), done: false })) }),
    ]) {
      const response = await a('/imports/browser', 'POST', { subjects, deadlines: [row(), invalid] });
      assert.equal(response.status, 400);
      assert.deepEqual((await a('/semesters')).body, []);
      assert.deepEqual((await a('/imports')).body, []);
      assert.deepEqual((await a('/deadlines')).body, []);
    }
    const mismatch = await a('/imports/browser', 'POST', { subjects, deadlines: [row({ progress: 0 })] });
    assert.equal(mismatch.body.code, 'LEGACY_IMPORT_INVALID');
    assert.ok(mismatch.body.fieldErrors['deadlines.0.progress']);
    assert.match(mismatch.body.message, /Deadline số 1/);
    assert.equal((await a('/imports/browser', 'POST', { subjects, deadlines: [row()] })).status, 201);
    const imported = (await a('/deadlines')).body[0];
    const renamed = await a('/deadlines/' + imported.id, 'PATCH', { title: 'Renamed only' });
    assert.equal(renamed.body.progress, 50); assert.equal(renamed.body.completedAt, null);
  } finally { await app.close(); }
});
test('legacy import preserves original completion instant, infers omitted progress and rolls back invalid references', async () => {
  const app = await start(); const a = app.client();
  try {
    await a('/auth/register', 'POST', { name: 'Import', email: 'history@example.test', password: 'Import-password-2026!' });
    const bad = await a('/imports/browser', 'POST', { subjects, deadlines: [row(), row({ subject: 'missing' })] });
    assert.equal(bad.status, 400); assert.deepEqual((await a('/imports')).body, []);
    const original = '2026-11-30T23:59:00+07:00';
    assert.equal((await a('/imports/browser', 'POST', { subjects, deadlines: [row({ title: 'Completed', progress: 100, checklist: [{ text: 'Done', done: true }], completedAt: original }), row({ title: 'Inferred', progress: undefined })] })).status, 201);
    const tasks = (await a('/deadlines')).body;
    const completed = tasks.find(item => item.title === 'Completed');
    const renamed = await a('/deadlines/' + completed.id, 'PATCH', { title: 'Rename preserves history' });
    assert.equal(renamed.body.progress, 100);
    assert.equal(renamed.body.completedAt, new Date(original).toISOString());
    assert.equal(tasks.find(item => item.title === 'Inferred').progress, 50);
  } finally { await app.close(); }
});
