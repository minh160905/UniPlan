import assert from 'node:assert/strict';
import { test } from 'vitest';
import { start } from './http.mjs';
const built = process.env.UNIPLAN_TEST_BUILD === '1';
const { createPlanner } = await import((built ? '../dist/' : '../src/') + 'planner.' + (built ? 'js' : 'ts'));
const { restoreSnapshot } = await import((built ? '../dist/' : '../src/') + 'snapshot-import.' + (built ? 'js' : 'ts'));
const account = name => ({ name, email: name + '@example.test', password: 'Snapshot-password-2026!' });
async function seed(a) {
  const term = (await a('/semesters', 'POST', { name: 'Học kỳ Web', start: '2026-01-01', end: '2027-12-31', state: 'current' })).body;
  const subject = (await a('/subjects', 'POST', { semesterId: term.id, code: 'WEB', name: 'Lập trình Web', lecturer: 'Giảng viên', color: '#123abc', note: 'Tiếng Việt\nDòng thứ hai', location: 'A101', slots: [{ weekday: 1, start: '07:30', end: '09:30', delivery: 'hybrid', location: 'B201' }] })).body;
  const task = (await a('/deadlines', 'POST', { subjectId: subject.id, title: 'Bài tập', dueAt: '2027-01-01T23:59', type: 'project', priority: 'high', estimatedHours: 2.5, reminderDays: 7, resourceUrl: 'https://example.test/document', checklist: [{ text: 'Xong', done: true }, { text: 'Chưa', done: false }] })).body;
  const completed = (await a('/deadlines', 'POST', { subjectId: subject.id, title: 'Đã hoàn thành', dueAt: '2027-01-02T23:59', progress: 100, checklist: [{ text: 'Hoàn tất', done: true }] })).body;
  await a('/events', 'POST', { subjectId: subject.id, title: 'Ôn tập', kind: 'review', startAt: '2027-01-01T09:00', endAt: '2027-01-01T10:00', location: 'Phòng 101' });
  return { term, subject, task, completed };
}
async function fixture() {
  const app = await start(), a = app.client(), b = app.client();
  await a('/auth/register', 'POST', account('source'));
  const target = (await b('/auth/register', 'POST', account('target'))).body;
  const seeded = await seed(a);
  const snapshot = (await a('/exports/json')).body;
  return { app, a, b, target, snapshot, ...seeded };
}
const preview = (a, snapshot) => a('/imports/snapshot/preview', 'POST', { snapshot });
const restore = (a, snapshot, previewToken) => a('/imports/snapshot', 'POST', { snapshot, previewToken });

test('snapshot export/preview/restore round trip preserves learning data/history, remaps IDs and keeps the destination account', async () => {
  const { app, a, b, target, snapshot } = await fixture();
  try {
    const viewed = await preview(b, snapshot);
    assert.equal(viewed.status, 200);
    assert.deepEqual(viewed.body.counts, { semesters: 1, subjects: 1, classSlots: 1, deadlines: 2, checklistItems: 3, events: 1 });
    assert.deepEqual((await b('/semesters')).body, []);
    const result = await restore(b, snapshot, viewed.body.previewToken);
    assert.equal(result.status, 201);
    const copied = (await b('/exports/json')).body;
    assert.equal(copied.profile.id, target.id); assert.equal(copied.profile.email, account('target').email);
    assert.notEqual(copied.semesters[0].id, snapshot.semesters[0].id);
    assert.notEqual(copied.subjects[0].id, snapshot.subjects[0].id);
    for (const key of ['name', 'start', 'end', 'state']) assert.deepEqual(copied.semesters[0][key], snapshot.semesters[0][key]);
    for (const key of ['name', 'code', 'lecturer', 'location', 'color', 'note', 'slots']) assert.deepEqual(copied.subjects[0][key], snapshot.subjects[0][key]);
    for (const original of snapshot.deadlines) {
      const task = copied.deadlines.find(row => row.title === original.title);
      assert.notEqual(task.id, original.id);
      assert.equal(task.subjectId, copied.subjects[0].id); assert.equal(task.semesterId, copied.semesters[0].id);
      for (const key of ['title', 'description', 'type', 'dueAt', 'priority', 'progress', 'estimatedHours', 'reminderDays', 'resourceUrl', 'completedAt', 'checklist']) assert.deepEqual(task[key], original[key], key);
    }
    for (const key of ['title', 'kind', 'startAt', 'endAt', 'location']) assert.deepEqual(copied.events[0][key], snapshot.events[0][key]);
    assert.equal(copied.events[0].subjectId, copied.subjects[0].id);
    const from = '2027-01-01', to = '2027-01-07';
    const sourceCalendar = (await a(`/calendar?from=${from}&to=${to}`)).body;
    const targetCalendar = (await b(`/calendar?from=${from}&to=${to}`)).body;
    assert.deepEqual(targetCalendar.map(row => [row.category, row.title, row.start, row.end]), sourceCalendar.map(row => [row.category, row.title, row.start, row.end]));
    const freshSource = (await a('/exports/json')).body;
    assert.deepEqual(freshSource.semesters, snapshot.semesters); assert.deepEqual(freshSource.deadlines, snapshot.deadlines);
    assert.equal((await b('/imports/snapshots')).body.length, 1);
    assert.equal((await a('/imports/snapshots')).body.length, 0);
    assert.equal((await b('/users/me/auth-methods')).body.password, true);
  } finally { await app.close(); }
});

test('additive restore previews collision renames, preserves the existing current semester and rejects duplicates independent of metadata/order', async () => {
  const { app, b, snapshot } = await fixture();
  try {
    const existing = await seed(b);
    const before = (await b('/exports/json')).body;
    const viewed = await preview(b, snapshot);
    assert.equal(viewed.status, 200);
    assert.equal(viewed.body.semesters[0].name, 'Học kỳ Web (nhập 2)');
    assert.equal(viewed.body.semesters[0].state, 'upcoming'); assert.equal(viewed.body.warnings.length, 2);
    assert.equal((await restore(b, snapshot, viewed.body.previewToken)).status, 201);
    const after = (await b('/exports/json')).body;
    assert.equal(after.semesters.length, 2); assert.equal(after.deadlines.length, 4);
    assert.deepEqual(after.semesters.find(row => row.id === existing.term.id), before.semesters[0]);
    assert.equal(after.deadlines.find(row => row.id === existing.task.id).version, existing.task.version);
    const modified = structuredClone(snapshot);
    modified.exportedAt = '2026-12-01T00:00:00Z'; modified.profile = { email: 'changed@example.test' };
    modified.deadlines.reverse(); modified.subjects[0].version = 999;
    const duplicate = await preview(b, modified);
    assert.equal(duplicate.status, 409); assert.equal(duplicate.body.code, 'SNAPSHOT_ALREADY_IMPORTED');
    assert.equal((await restore(b, snapshot, viewed.body.previewToken)).status, 409);
    assert.equal((await b('/deadlines')).body.length, 4);
  } finally { await app.close(); }
});

test('snapshot validation rejects invalid versions, references, IDs, scopes, checklist/history, slots and unsafe URLs without learning-data writes', async () => {
  const { app, b, snapshot } = await fixture();
  try {
    const bad = [
      x => { x.version = 2; }, x => { x.semesters.push(x.semesters[0]); },
      x => { x.subjects[0].semesterId = 999; }, x => { x.deadlines[0].subjectId = 'missing'; },
      x => { x.deadlines[0].semesterId = 999; }, x => { x.deadlines[0].progress = 0; },
      x => { x.deadlines[0].resourceUrl = 'javascript:alert(1)'; }, x => { x.deadlines[0].completedAt = '2026-12-01T00:00:00Z'; },
      x => { x.subjects[0].slots.push({ ...x.subjects[0].slots[0] }); }, x => { x.events[0].endAt = x.events[0].startAt; },
      x => { x.credentials = [{ password_hash: 'should-never-import' }]; }, x => { x.semesters[0].end = '2026-02-30'; },
    ];
    for (const mutate of bad) {
      const copy = structuredClone(snapshot); mutate(copy);
      assert.equal((await preview(b, copy)).status, 400);
      assert.deepEqual((await b('/semesters')).body, []);
      assert.deepEqual((await b('/imports/snapshots')).body, []);
    }
  } finally { await app.close(); }
});

test('preview token binds owner, expiry, content and the exact target plan; changed data requires a new preview', async () => {
  const { app, a, b, snapshot } = await fixture();
  try {
    const viewed = (await preview(b, snapshot)).body;
    assert.equal((await restore(a, snapshot, viewed.previewToken)).status, 409);
    assert.equal((await restore(b, snapshot, 'a'.repeat(64))).status, 409);
    const changed = structuredClone(snapshot); changed.deadlines[0].title = 'Changed content';
    assert.equal((await restore(b, changed, viewed.previewToken)).body.code, 'SNAPSHOT_PREVIEW_STALE');
    await b('/semesters', 'POST', { name: 'Học kỳ Web', start: '2026-01-01', end: '2027-12-31', state: 'current' });
    assert.equal((await restore(b, snapshot, viewed.previewToken)).body.code, 'SNAPSHOT_PREVIEW_STALE');
    const renewed = (await preview(b, snapshot)).body;
    await app.db.run("UPDATE snapshot_previews SET expires_at='2000-01-01T00:00:00Z'");
    assert.equal((await restore(b, snapshot, renewed.previewToken)).body.code, 'SNAPSHOT_PREVIEW_INVALID');
    assert.equal((await b('/semesters')).body.length, 1); assert.equal((await b('/deadlines')).body.length, 0);
    assert.equal((await restore(b, snapshot, (await preview(b, snapshot)).body.previewToken)).status, 201);
  } finally { await app.close(); }
});

test('restore failures roll back every row, preserve the preview for retry, and concurrent commits cannot duplicate', async () => {
  const { app, b, target, snapshot } = await fixture();
  try {
    const viewed = (await preview(b, snapshot)).body;
    const planner = createPlanner(app.db);
    const broken = { ...planner, saveEvent: async () => { throw new Error('Simulated storage failure'); } };
    await assert.rejects(restoreSnapshot(app.db, broken, target.id, snapshot, viewed.previewToken), /Simulated storage failure/);
    assert.deepEqual((await b('/semesters')).body, []); assert.deepEqual((await b('/deadlines')).body, []);
    assert.deepEqual((await b('/imports/snapshots')).body, []);
    const responses = await Promise.all([restore(b, snapshot, viewed.previewToken), restore(b, snapshot, viewed.previewToken)]);
    assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
    assert.equal((await b('/deadlines')).body.length, 2); assert.equal((await b('/imports/snapshots')).body.length, 1);
  } finally { await app.close(); }
});

test('snapshot preview/restore require session and CSRF and reject oversized bodies', async () => {
  const { app, b, snapshot } = await fixture();
  try {
    const anonymous = app.client();
    assert.equal((await preview(anonymous, snapshot)).status, 401);
    assert.equal((await b('/imports/snapshot/preview', 'POST', { snapshot }, { 'X-CSRF-Token': '0'.repeat(64) })).status, 403);
    const huge = structuredClone(snapshot); huge.profile = { oversized: 'x'.repeat(5 * 1024 * 1024 + 2048) };
    assert.equal((await preview(b, huge)).status, 413);
    assert.deepEqual((await b('/semesters')).body, []);
  } finally { await app.close(); }
});
