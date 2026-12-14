import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { start } from './http.mjs';

async function fixture() {
  const app = await start(), a = app.client(), b = app.client();
  for (const [name, client] of [['owner', a], ['other', b]]) {
    assert.equal((await client('/auth/register', 'POST', { name, email: name + '@example.test', password: 'Business-test-2026!' })).status, 201);
  }
  const term = (await a('/semesters', 'POST', { name: 'Học kỳ biên', start: '2028-02-28', end: '2028-03-06', state: 'current' })).body;
  const subject = (await a('/subjects', 'POST', { semesterId: term.id, code: 'EDGE', name: 'Môn kiểm tra', slots: [{ weekday: 1, start: '00:00', end: '01:00', delivery: 'online', location: 'Phòng trực tuyến' }, { weekday: 7, start: '23:00', end: '23:59', delivery: 'campus', location: 'A101' }] })).body;
  const task = async (input = {}) => {
    const result = await a('/deadlines', 'POST', { subjectId: subject.id, title: 'Nhắc việc', dueAt: '2028-02-29T12:00', ...input });
    assert.equal(result.status, 201, JSON.stringify(result.body)); return result.body;
  };
  return { app, a, b, term, subject, task };
}

test('reminder windows include exact 1/3/7-day and 24-hour boundaries without rounding Vietnam dates', async () => {
  const { app, a, task } = await fixture();
  const now = Date.now(), clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    const expected = [];
    for (const days of [1, 3, 7]) {
      const at = await task({ title: `Đúng ${days} ngày`, reminderDays: days, dueAt: new Date(now + days * 86_400_000).toISOString() });
      expected.push(at.id);
      await task({ title: `Ngoài ${days} ngày`, reminderDays: days, dueAt: new Date(now + days * 86_400_000 + 1).toISOString() });
    }
    const overdue = await task({ dueAt: new Date(now - 1).toISOString() });
    const dueNow = await task({ dueAt: new Date(now).toISOString() });
    const afterDay = await task({ reminderDays: 3, dueAt: new Date(now + 86_400_001).toISOString() });
    const notices = (await a('/notifications')).body;
    assert.equal(notices.unread, 6);
    assert.deepEqual(notices.items.map(x => x.id).sort((x,y)=>x-y), [...expected, overdue.id, dueNow.id, afterDay.id].sort((x,y)=>x-y));
    const level = id => notices.items.find(x => x.id === id).level;
    assert.equal(level(expected[0]), 'urgent'); assert.equal(level(expected[1]), 'soon');
    assert.equal(level(overdue.id), 'overdue'); assert.equal(level(dueNow.id), 'urgent'); assert.equal(level(afterDay.id), 'soon');
  } finally { clock.mockRestore(); await app.close(); }
});

test('reminder reads are owner scoped, idempotent and due-specific; toggle/archive/completion preserve read history', async () => {
  const { app, a, b, term, task } = await fixture();
  try {
    const dueAt = new Date(Date.now() - 60_000).toISOString();
    await a('/users/me', 'PATCH', { reminderDays: 7 });
    const first = await task({ dueAt }), second = await task({ dueAt });
    assert.equal(first.reminderDays, 7);
    await a('/users/me', 'PATCH', { reminderDays: 1 });
    assert.equal((await a(`/deadlines/${first.id}`)).body.reminderDays, 7, 'Default changes must not rewrite existing deadlines');
    assert.equal((await b(`/notifications/${first.id}/read`, 'POST')).status, 404);
    assert.equal((await a(`/notifications/${first.id}/read`, 'POST')).body.unread, 1);
    await a(`/notifications/${first.id}/read`, 'POST');
    assert.equal((await a('/notifications/read', 'POST')).body.unread, 0);
    await a('/notifications/read', 'POST');
    assert.equal((await app.db.get('SELECT count(*) AS n FROM notification_reads')).n, 2);
    assert.equal((await a(`/deadlines/${first.id}`, 'PATCH', { dueAt: new Date(Date.parse(dueAt) - 60_000).toISOString() })).status, 200);
    assert.equal((await a('/notifications')).body.unread, 1);
    await a('/users/me', 'PATCH', { notificationsEnabled: false });
    assert.deepEqual((await a('/notifications')).body, { unread: 0, items: [] });
    assert.equal((await a(`/notifications/${first.id}/read`, 'POST')).status, 404);
    await a('/users/me', 'PATCH', { notificationsEnabled: true });
    assert.equal((await a('/notifications')).body.unread, 1);
    await a(`/semesters/${term.id}`, 'PATCH', { state: 'archived' });
    assert.deepEqual((await a('/notifications')).body, { unread: 0, items: [] });
    await a(`/semesters/${term.id}`, 'PATCH', { state: 'current' });
    await a(`/deadlines/${first.id}/status`, 'PATCH', { status: 'completed' });
    const remaining = (await a('/notifications')).body;
    assert.equal(remaining.unread, 0); assert.deepEqual(remaining.items.map(x=>x.id), [second.id]);
    await a(`/deadlines/${first.id}/status`, 'PATCH', { status: 'pending' });
    assert.equal((await a('/notifications')).body.unread, 1);
    assert.deepEqual((await b('/notifications')).body, { unread: 0, items: [] });
  } finally { await app.close(); }
});

test('calendar uses inclusive Vietnam days, half-open event overlap and semester bounds across leap day', async () => {
  const { app, a, b, term, subject, task } = await fixture();
  try {
    const before = await task({ title: 'Trước ngày', dueAt: '2028-02-28T23:59:59.999+07:00' });
    const first = await task({ title: 'Đầu ngày', dueAt: '2028-02-28T17:00:00Z' });
    const last = await task({ title: 'Cuối ngày', dueAt: '2028-02-29T23:59:59.999+07:00' });
    const after = await task({ title: 'Ngày kế', dueAt: '2028-03-01T00:00+07:00' });
    const otherTerm = await a('/semesters', 'POST', { name: 'Học kỳ khác', start: '2028-02-28', end: '2028-03-06' });
    assert.equal(otherTerm.status, 201);
    const otherSubject = await a('/subjects', 'POST', { semesterId: otherTerm.body.id, code: 'OTHER', name: 'Môn thuộc kỳ khác' });
    assert.equal(otherSubject.status, 201);
    const unscopedTask = await task({ subjectId: otherSubject.body.id, title: 'Deadline thuộc kỳ khác' });
    for (const [title, startAt, endAt] of [
      ['Kết thúc đúng đầu ngày', '2028-02-28T23:00', '2028-02-29T00:00'],
      ['Giao ngày', '2028-02-28T23:59', '2028-02-29T00:01'],
      ['Cuối ngày', '2028-02-29T23:59', '2028-03-01T00:01'],
      ['Bắt đầu ngày kế', '2028-03-01T00:00', '2028-03-01T01:00'],
    ]) assert.equal((await a('/events', 'POST', { subjectId: subject.id, title, startAt, endAt, kind: 'review' })).status, 201);
    const query = `/calendar?from=2028-02-29&to=2028-02-29&semesterId=${term.id}`;
    const items = (await a(query)).body;
    assert.deepEqual(items.filter(x=>x.category==='deadline').map(x=>x.id), [first.id, last.id]);
    const unscoped = await a('/calendar?from=2028-02-29&to=2028-02-29');
    assert.equal(unscoped.status, 200);
    assert.ok(unscoped.body.some(x => x.category === 'deadline' && x.id === unscopedTask.id));
    assert.ok(!items.some(x=>x.category==='deadline' && [before.id,after.id].includes(x.id)));
    assert.deepEqual(items.filter(x=>x.category==='event').map(x=>x.title).sort(), ['Cuối ngày','Giao ngày']);
    const classes = (await a(`/calendar?from=2028-02-21&to=2028-03-13&semesterId=${term.id}`)).body.filter(x=>x.category==='class');
    assert.deepEqual(classes.map(x=>x.start), ['2028-02-28T00:00','2028-03-05T23:00','2028-03-06T00:00']);
    assert.equal((await b(query)).status, 404);
    assert.equal((await b(`/deadlines?semesterId=${term.id}`)).status, 404);
    for (const range of ['from=2027-02-29&to=2027-03-01','from=2028-03-01&to=2028-02-29','from=2028-01-01&to=2028-04-10']) assert.equal((await a('/calendar?'+range)).status, 400);
    assert.equal((await a('/calendar?from=2028-01-01&to=2028-04-09')).status, 200); // 100 inclusive days in leap year.
  } finally { await app.close(); }
});

// Inspect the exported wire format independently: unfold, split components and decode TEXT.
// This is a targeted RFC 5545 oracle, not a claim to implement a general calendar consumer.
function parseCalendar(text) {
  assert.ok(text.endsWith('\r\n'));
  assert.ok(!text.replaceAll('\r\n','').includes('\n'));
  for (const line of text.trimEnd().split('\r\n')) {
    assert.ok(Buffer.byteLength(line) <= 75, line);
    new TextDecoder('utf-8', { fatal:true }).decode(Buffer.from(line));
  }
  const unfolded = text.replace(/\r\n[ \t]/g, '');
  return [...unfolded.matchAll(/BEGIN:VEVENT\r\n([\s\S]*?)END:VEVENT/g)].map(match => Object.fromEntries(match[1].trimEnd().split('\r\n').map(line => {
    const colon = line.indexOf(':'); return [line.slice(0,colon), line.slice(colon+1)];
  })));
}
const textValue = value => value.replace(/\\([nN,;\\])/g, (_, ch) => /n/i.test(ch) ? '\n' : ch);
const utc = value => Date.parse(value.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z'));

test('ICS preserves UTF-8 TEXT and escapes injection; weekly occurrences agree with calendar at both semester boundaries', async () => {
  const { app, a, b, term, subject, task } = await fixture();
  try {
    const title = 'Ôn tập 📚, Web; '.repeat(6).trim(), description = 'Đường dẫn \\ máy\nBEGIN:VEVENT\r\nSUMMARY:Không phải sự kiện mới; a,b';
    const deadline = await task({ title, description, dueAt:'2028-02-29T00:00' });
    const response = await a('/exports/ics'), entries = parseCalendar(response.body);
    assert.equal(response.status, 200); assert.match(response.headers.get('content-type'), /text\/calendar/);
    assert.equal(entries.length, 3);
    const item = entries.find(x=>x.UID.includes(`-deadline-${deadline.id}@`));
    assert.equal(textValue(item.SUMMARY), title); assert.equal(textValue(item.DESCRIPTION), description.replaceAll('\r\n','\n'));
    assert.equal(item.DTSTART, '20280228T170000Z');
    const apiClasses = (await a(`/calendar?from=2028-02-21&to=2028-03-13&semesterId=${term.id}`)).body.filter(x=>x.category==='class');
    const occurrences = [];
    for (const entry of entries.filter(x=>x.RRULE)) {
      assert.match(entry.RRULE, /^FREQ=WEEKLY;UNTIL=\d{8}T\d{6}Z$/);
      const end = utc(entry.RRULE.split('UNTIL=')[1]);
      for (let at=utc(entry.DTSTART); at<=end; at+=604_800_000) occurrences.push(new Date(at).toISOString());
      assert.equal(utc(entry.DTEND)-utc(entry.DTSTART), entry.UID.includes('-1-00:00@') ? 3_600_000 : 3_540_000);
    }
    assert.deepEqual(occurrences.sort(), apiClasses.map(x=>new Date(x.start+':00+07:00').toISOString()).sort());
    const otherTerm = (await a('/semesters','POST',{name:'Kỳ một ngày',start:'2028-02-29',end:'2028-02-29'})).body;
    await a('/subjects','POST',{semesterId:otherTerm.id,code:'NONE',name:'Không có buổi học',slots:[{weekday:1,start:'09:00',end:'10:00'}]});
    const second = parseCalendar((await a('/exports/ics')).body);
    assert.deepEqual(second.map(x=>x.UID), entries.map(x=>x.UID));
    assert.equal(parseCalendar((await b('/exports/ics')).body).length, 0);
  } finally { await app.close(); }
});

test('subject/semester deletion cascades slots, tasks, checklist, events and reads while keeping unrelated owners and semesters', async () => {
  const { app, a, b, term, subject, task } = await fixture();
  try {
    const keepTerm = (await a('/semesters','POST',{name:'Giữ lại',start:'2028-01-01',end:'2028-12-31'})).body;
    const keepSubject = (await a('/subjects','POST',{semesterId:keepTerm.id,code:'KEEP',name:'Giữ lại'})).body;
    const kept = await task({subjectId:keepSubject.id,title:'Không xóa',dueAt:'2020-01-01T12:00'});
    const foreignTerm = (await b('/semesters','POST',{name:'Tài khoản khác',start:'2028-01-01',end:'2028-12-31'})).body;
    const foreignSubject = (await b('/subjects','POST',{semesterId:foreignTerm.id,code:'OTHER',name:'Khác'})).body;
    const foreign = (await b('/deadlines','POST',{subjectId:foreignSubject.id,title:'Riêng tư',dueAt:'2020-01-01T12:00'})).body;
    for (const resource of ['subjects','semesters']) {
      const current = resource==='subjects' ? {term,subject} : {
        term:(await a('/semesters','POST',{name:'Xóa toàn kỳ',start:'2028-01-01',end:'2028-12-31'})).body,
      };
      if (!current.subject) current.subject=(await a('/subjects','POST',{semesterId:current.term.id,code:'DELETE',name:'Môn xóa',slots:[{weekday:1,start:'08:00',end:'09:00'}]})).body;
      const doomed=await task({subjectId:current.subject.id,dueAt:'2020-01-01T12:00',checklist:[{text:'Bước xóa',done:false}]});
      const event=(await a('/events','POST',{subjectId:current.subject.id,title:'Sự kiện xóa',kind:'review',startAt:'2028-02-29T09:00',endAt:'2028-02-29T10:00'})).body;
      await a(`/notifications/${doomed.id}/read`,'POST');
      const id=resource==='subjects' ? current.subject.id : current.term.id;
      assert.equal((await b(`/${resource}/${id}`,'DELETE')).status,404);
      assert.equal((await a(`/${resource}/${id}`,'DELETE')).status,204);
      for (const path of [`/subjects/${current.subject.id}`,`/deadlines/${doomed.id}`,`/events/${event.id}`]) assert.equal((await a(path)).status,404);
      for (const [table,column,value] of [['class_slots','subject_id',current.subject.id],['checklist_items','deadline_id',doomed.id],['notification_reads','deadline_id',doomed.id]]) assert.equal((await app.db.get(`SELECT count(*) AS n FROM ${table} WHERE ${column}=?`,value)).n,0);
      assert.equal((await a('/semesters/'+current.term.id)).status,resource==='subjects'?200:404);
      assert.equal((await a('/deadlines/'+kept.id)).status,200);
      assert.equal((await b('/deadlines/'+foreign.id)).status,200);
      assert.ok(!(await a('/notifications')).body.items.some(x=>x.id===doomed.id));
    }
  } finally { await app.close(); }
});
