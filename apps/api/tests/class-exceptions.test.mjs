import assert from 'node:assert/strict';
import { test } from 'vitest';
import { start } from './http.mjs';

test('one-off class changes respect owner, revisions and conflicts, and survive ICS export and JSON restore', async () => {
  const app = await start(), a = app.client(), b = app.client();
  try {
    for (const [client, name] of [[a, 'source'], [b, 'target']])
      assert.equal((await client('/auth/register', 'POST', { name, email: name + '@example.test', password: 'Class-test-2028!' })).status, 201);
    const term = (await a('/semesters', 'POST', { name: 'Kỳ kiểm thử', start: '2028-02-28', end: '2028-04-04' })).body;
    const slots = [{ weekday: 1, start: '08:00', end: '09:00' }];
    const subject = (await a('/subjects', 'POST', { semesterId: term.id, name: 'Lập trình', code: 'WEB', slots })).body;
    const other = (await a('/subjects', 'POST', { semesterId: term.id, name: 'Môn khác', code: 'OTHER', slots: [{ weekday: 3, start: '09:00', end: '11:00' }] })).body;
    const path = '/class-exceptions/' + subject.id;
    const body = { originalDate: '2028-02-28', slotStart: '08:00', change: { action: 'makeup', date: '2028-03-08', start: '09:30', end: '10:30', location: 'Phòng B' } };
    const version = { 'X-Record-Version': String(subject.version) };
    const view = async (client, date) => (await client(`/calendar?from=${date}&to=${date}`)).body;
    assert.equal((await b(path, 'PUT', body, version)).status, 404);
    assert.equal((await a(path, 'PUT', body)).status, 428);
    assert.equal((await a(path, 'PUT', { ...body, change: { ...body.change, date: '2028-04-05' } }, version)).status, 400);
    const warning = await a(path, 'PUT', body, version);
    assert.equal(warning.body.code, 'CLASS_TIME_CONFLICT');
    assert.match(warning.body.message, /Môn khác/);
    assert.equal((await view(a, body.originalDate))[0].exception, undefined);
    assert.equal((await a(path, 'PUT', { ...body, allowConflict: true }, version)).status, 204);
    assert.equal((await a(path, 'PUT', body, version)).body.code, 'RECORD_CONFLICT');
    assert.equal((await view(a, body.originalDate)).length, 0);
    assert.equal((await view(a, '2028-03-06'))[0].exception, undefined);
    const replacement = (await view(a, body.change.date)).find(item => item.subjectId === subject.id);
    assert.equal(replacement.exception.action, 'makeup');
    assert.equal(replacement.start, '2028-03-08T09:30');
    assert.ok((await view(a, body.change.date)).some(item => item.subjectId === other.id));
    assert.equal((await a('/subjects/' + subject.id, 'PATCH', { name: 'Lập trình Web', slots })).status, 200);
    assert.equal((await a('/subjects/' + subject.id, 'PATCH', { slots: [] })).status, 409);
    assert.equal((await a('/semesters/' + term.id, 'PATCH', { end: '2028-03-07' })).status, 409);
    const current = async () => ({ 'X-Record-Version': String((await a('/subjects/' + subject.id)).body.version) });
    assert.equal((await a(path, 'PUT', { originalDate: '2028-03-06', slotStart: '08:00', change: { action: 'cancel' } }, await current())).status, 204);
    assert.equal((await view(a, '2028-03-06'))[0].exception.action, 'cancel');
    const ics = (await a('/exports/ics')).body.replace(/\r\n /g, '');
    assert.match(ics, /EXDATE:20280228T010000Z/);
    assert.match(ics, /EXDATE:20280306T010000Z/);
    assert.match(ics, /DTSTART:20280308T023000Z\r\nSUMMARY:Lập trình Web \(Học bù\)/);
    const snapshot = (await a('/exports/json')).body;
    assert.equal(snapshot.classExceptions.length, 2);
    const invalid = structuredClone(snapshot);
    invalid.classExceptions[0].slotStart = '06:00';
    assert.equal((await b('/imports/snapshot/preview', 'POST', { snapshot: invalid })).status, 400);
    const preview = await b('/imports/snapshot/preview', 'POST', { snapshot });
    assert.equal(preview.status, 200);
    assert.equal((await b('/imports/snapshot', 'POST', { snapshot, previewToken: preview.body.previewToken })).status, 201);
    const restored = (await view(b, '2028-03-08')).find(item => item.exception?.action === 'makeup');
    assert.equal(restored.location, replacement.location);
    assert.notEqual(restored.subjectId, subject.id);
    assert.equal((await a(path, 'PUT', { ...body, change: null }, await current())).status, 204);
    assert.equal((await view(a, body.originalDate))[0].exception, undefined);
    assert.equal((await a('/subjects/' + subject.id, 'DELETE')).status, 204);
    assert.equal((await a('/exports/json')).body.classExceptions, undefined);
  } finally { await app.close(); }
});
