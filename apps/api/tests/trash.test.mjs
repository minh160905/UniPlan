import assert from 'node:assert/strict';
import { test } from 'vitest';
import { start } from './http.mjs';

test('trash restores a whole semester, preserves child IDs and detects restore plan changes', async () => {
  const app = await start(), a = app.client(), b = app.client();
  try {
    for (const [client, name] of [[a, 'owner'], [b, 'other']])
      assert.equal((await client('/auth/register', 'POST', { name, email: name + '@example.test', password: 'Trash-fixture-2028!' })).status, 201);
    const term = (await a('/semesters', 'POST', { name: 'Học kỳ gốc', start: '2028-02-01', end: '2028-04-10', state: 'current' })).body;
    const subject = (await a('/subjects', 'POST', { semesterId: term.id, name: 'Web', code: 'WEB', slots: [{ weekday: 1, start: '08:00', end: '09:00' }] })).body;
    assert.equal((await a('/class-exceptions/' + subject.id, 'PUT', { originalDate: '2028-02-28', slotStart: '08:00', change: { action: 'cancel' } }, { 'X-Record-Version': String(subject.version) })).status, 204);
    const task = (await a('/deadlines', 'POST', { subjectId: subject.id, title: 'Bài tập', dueAt: '2028-02-09T12:00', checklist: [{ text: 'Nộp bài', done: true }] })).body;
    const leaf = (await a('/events', 'POST', { subjectId: subject.id, title: 'Ôn tập', kind: 'review', startAt: '2028-02-29T10:00', endAt: '2028-02-29T11:00' })).body;
    const removedEvent = (await a('/events', 'POST', { subjectId: subject.id, title: 'Bỏ buổi', kind: 'review', startAt: '2028-03-01T10:00', endAt: '2028-03-01T11:00' })).body;
    assert.equal((await a('/events/' + removedEvent.id, 'DELETE')).status, 204);
    assert.deepEqual((await a('/deletion-impact/' + term.id + '?kind=semesters')).body, { subjects: 1, slots: 1, deadlines: 1, events: 1 });
    assert.equal((await a('/semesters/' + term.id, 'DELETE')).status, 204);
    assert.equal((await a('/deadlines/' + task.id)).status, 404);
    const entries = (await a('/trash')).body;
    const group = entries.find(row => row.kind === 'semesters'), event = entries.find(row => row.kind === 'events');
    assert.equal((await a('/trash/' + event.id + '/preview')).status, 409);
    assert.equal((await b('/trash/' + group.id + '/preview')).status, 404);
    assert.equal((await b('/trash/' + group.id, 'DELETE')).status, 404);
    const base = '/trash/' + group.id;
    const firstPlan = (await a(base + '/preview')).body;
    await a('/semesters', 'POST', { name: term.name, start: term.start, end: term.end, state: 'current' });
    assert.equal((await a(base + '/restore', 'POST', firstPlan)).body.code, 'TRASH_PREVIEW_CHANGED');
    const preview = (await a(base + '/preview')).body;
    assert.equal(preview.details.length, 2);
    assert.equal((await a(base + '/restore', 'POST', preview)).status, 204);
    const restored = (await a('/deadlines/' + task.id)).body;
    assert.equal(restored.version, task.version + 1);
    assert.equal(restored.completedAt, task.completedAt);
    assert.deepEqual(restored.checklist, task.checklist);
    assert.equal((await a('/events/' + leaf.id)).status, 200);
    assert.equal((await a('/calendar?from=2028-02-28&to=2028-02-28')).body[0].exception.action, 'cancel');
    const eventPath = '/trash/' + event.id;
    assert.equal((await a(eventPath + '/restore', 'POST', (await a(eventPath + '/preview')).body)).status, 204);
    assert.deepEqual((await a('/trash')).body, []);
    assert.equal((await a('/deadlines/' + task.id, 'DELETE')).status, 204);
    const remaining = (await a('/trash')).body[0];
    assert.equal((await a('/trash/' + remaining.id, 'DELETE')).status, 204);
    assert.equal((await a('/trash/' + remaining.id + '/preview')).status, 404);
  } finally { await app.close(); }
});
