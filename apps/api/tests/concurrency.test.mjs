import assert from 'node:assert/strict';
import { test } from 'vitest';
import { start } from './http.mjs';
async function fixture() {
  const app = await start(); const a = app.client();
  const account = { name: 'Version', email: 'version@example.test', password: 'Version-password-2026!' };
  await a('/auth/register', 'POST', account);
  const term = (await a('/semesters', 'POST', { name: 'Version term', start: '2026-01-01', end: '2027-12-31', state: 'current' })).body;
  const subject = (await a('/subjects', 'POST', { semesterId: term.id, code: 'VER', name: 'Version subject' })).body;
  const task = (await a('/deadlines', 'POST', { subjectId: subject.id, title: 'Original', dueAt: '2027-01-01T23:59' })).body;
  return { app, a, account, term, subject, task };
}
const header = item => ({ 'X-Record-Version': String(item.version) });
test('stale editor cannot overwrite completion, change checklist or delete after another tab updates', async () => {
  const { app, a, account, task } = await fixture();
  try {
    const b = app.client(); await b('/auth/login', 'POST', account);
    const complete = await b(`/deadlines/${task.id}/status`, 'PATCH', { status: 'completed' }, header(task));
    assert.equal(complete.status, 200); assert.ok(complete.body.version > task.version);
    for (const [path, method, body] of [
      [`/deadlines/${task.id}`, 'PATCH', { title: 'Old draft', progress: 0 }],
      [`/deadlines/${task.id}/checklist`, 'PUT', { checklist: [{ text: 'Old step', done: false }] }],
      [`/deadlines/${task.id}/status`, 'PATCH', { status: 'pending' }],
      [`/deadlines/${task.id}`, 'DELETE', undefined],
    ]) {
      const stale = await a(path, method, body, header(task));
      assert.equal(stale.status, 409); assert.equal(stale.body.code, 'RECORD_CONFLICT');
    }
    const unchanged = (await a('/deadlines/' + task.id)).body;
    assert.equal(unchanged.progress, 100); assert.equal(unchanged.title, 'Original');
    assert.equal(unchanged.completedAt, complete.body.completedAt);
    assert.equal((await a('/deadlines/' + task.id, 'PATCH', { title: 'Reviewed latest' }, header(unchanged))).status, 200);
  } finally { await app.close(); }
});
test('version is required, validated and owner-scoped; old clients cannot bypass the check', async () => {
  const { app, a, task } = await fixture();
  try {
    for (const [value, expected] of [['', 428], ['0', 400], ['1.5', 400], ['9007199254740992', 400]]) {
      assert.equal((await a('/deadlines/' + task.id, 'PATCH', { title: 'Invalid header' }, { 'X-Record-Version': value })).status, expected);
    }
    const b = app.client(); await b('/auth/register', 'POST', { name: 'Other', email: 'other@example.test', password: 'Version-password-2026!' });
    assert.equal((await b('/deadlines/' + task.id, 'DELETE', undefined, header(task))).status, 404);
    assert.equal((await a('/deadlines/' + task.id)).body.version, task.version);
  } finally { await app.close(); }
});
test('same-version concurrent requests allow exactly one mutation', async () => {
  const { app, a, task } = await fixture();
  try {
    const responses = await Promise.all([
      a(`/deadlines/${task.id}/status`, 'PATCH', { status: 'completed' }, header(task)),
      a(`/deadlines/${task.id}/checklist`, 'PUT', { checklist: [{ text: 'A', done: false }] }, header(task)),
    ]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    assert.equal((await a('/deadlines/' + task.id)).body.version, task.version + 1);
  } finally { await app.close(); }
});
test('semester, subject and event updates/deletes use versions; implicit archiving increments the old semester', async () => {
  const { app, a, term, subject } = await fixture();
  try {
    const event = (await a('/events', 'POST', { title: 'Review', kind: 'review', subjectId: subject.id, startAt: '2027-01-01T09:00', endAt: '2027-01-01T10:00' })).body;
    for (const [path, record] of [['/semesters/', term], ['/subjects/', subject], ['/events/', event]]) {
      const changed = await a(path + record.id, 'PATCH', path === '/events/' ? { title: 'Updated' } : { name: 'Updated' }, header(record));
      assert.equal(changed.status, 200); assert.equal(changed.body.version, record.version + 1);
      assert.equal((await a(path + record.id, 'DELETE', undefined, header(record))).status, 409);
    }
    const beforeArchive = (await a('/semesters/' + term.id)).body;
    await a('/semesters', 'POST', { name: 'New current', start: '2027-01-01', end: '2027-12-31', state: 'current' });
    const archived = (await a('/semesters/' + term.id)).body;
    assert.equal(archived.state, 'archived'); assert.equal(archived.version, beforeArchive.version + 1);
    assert.equal((await a('/semesters/' + term.id, 'PATCH', { state: 'current' }, header(beforeArchive))).status, 409);
  } finally { await app.close(); }
});
