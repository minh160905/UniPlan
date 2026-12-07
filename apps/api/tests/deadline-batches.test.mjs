import assert from 'node:assert/strict';
import { test } from 'vitest';
import { start } from './http.mjs';

test('weekly preview checks semester dates, retry creates one series and each checklist remains independent', async () => {
  const app = await start(), a = app.client(), b = app.client();
  try {
    for (const [client, name] of [[a, 'owner'], [b, 'other']])
      assert.equal((await client('/auth/register', 'POST', { name, email: name + '@example.test', password: 'Weekly-tests-2028!' })).status, 201);
    const term = (await a('/semesters', 'POST', { name: 'Kỳ mùa xuân', start: '2028-02-01', end: '2028-04-15' })).body;
    const subject = (await a('/subjects', 'POST', { semesterId: term.id, name: 'Kiểm thử', code: 'TEST' })).body;
    const draft = {
      until: '2028-03-15',
      template: { subjectId: subject.id, title: 'Bài mỗi tuần', dueAt: '2028-02-28T17:15:00Z', progress: 100, checklist: [{ text: 'Làm bài', done: true }] },
    };
    const previewPath = '/deadlines/weekly/preview';
    assert.equal((await b(previewPath, 'POST', draft)).status, 404);
    assert.equal((await a(previewPath, 'POST', { ...draft, until: '2028-04-16' })).status, 400);
    assert.equal((await a(previewPath, 'POST', { ...draft, until: '2028-03-01' })).status, 400);
    const { requestId, dueDates } = (await a(previewPath, 'POST', draft)).body;
    assert.deepEqual(dueDates, ['2028-02-29T00:15', '2028-03-07T00:15', '2028-03-14T00:15']);
    assert.deepEqual((await a('/deadlines')).body, []);
    const data = { ...draft, requestId, dueDates };
    assert.equal((await a('/deadlines/weekly', 'POST', { ...data, dueDates: dueDates.slice(0, 2) })).body.code, 'WEEKLY_PREVIEW_CHANGED');
    assert.deepEqual((await a('/deadlines')).body, []);
    const responses = await Promise.all([a('/deadlines/weekly', 'POST', data), a('/deadlines/weekly', 'POST', data)]);
    assert.ok(responses.every(response => response.status === 201 && response.body.count === 3));
    assert.equal((await a('/deadlines/weekly', 'POST', { ...data, template: { ...draft.template, title: 'Khác' } })).status, 409);
    const rows = (await a('/deadlines')).body;
    assert.equal(rows.length, 3);
    assert.ok(rows.every(row => row.progress === 0 && row.completedAt === null));
    const check = async id => (await a('/deadlines/' + id)).body.checklist;
    const batch = (records, change) => a('/deadlines/batch', 'PATCH', { records: records.map(({ id, version }) => ({ id, version })), change });
    assert.deepEqual((await batch([rows[0], rows[1]], { action: 'complete' })).body, { updated: 2, skipped: 0 });
    assert.equal((await check(rows[0].id))[0].done, true);
    assert.equal((await check(rows[2].id))[0].done, false);
    assert.equal((await batch([rows[2], rows[0]], { action: 'priority', priority: 'high' })).body.code, 'RECORD_CONFLICT');
    assert.equal((await a('/deadlines/' + rows[2].id)).body.priority, 'medium');
    const current = (await a('/deadlines')).body;
    assert.equal((await b('/deadlines/batch', 'PATCH', { records: [{ id: current[0].id, version: current[0].version }], change: { action: 'reopen' } })).status, 404);
    assert.equal((await batch([current[0], current[0]], { action: 'reopen' })).status, 400);
    assert.deepEqual((await batch(current, { action: 'reopen' })).body, { updated: 2, skipped: 1 });
    assert.equal((await check(rows[0].id))[0].done, false);
    const reopened = (await a('/deadlines')).body;
    assert.ok(reopened.every(row => row.progress === 0 && row.completedAt === null));
    assert.deepEqual((await batch(reopened, { action: 'priority', priority: 'high' })).body, { updated: 3, skipped: 0 });
  } finally { await app.close(); }
});
