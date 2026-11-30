import { DAY, dayStart, localDay, shiftDay } from './storage.mjs';
import * as v from './validation.mjs';

export function statistics(planner, uid, query) {
  const items = planner.listDeadlines(uid, query);
  const counts = { pending: 0, in_progress: 0, completed: 0, overdue: 0 };
  const bySubject = new Map();
  let onTime = 0;
  for (const item of items) {
    counts[item.status]++;
    onTime += Number(item.onTime === true);
    const course = bySubject.get(item.subjectId) || {
      id: item.subjectId, name: item.subjectName, code: item.subjectCode, color: item.color, total: 0, completed: 0,
    };
    course.total++;
    course.completed += Number(item.status === 'completed');
    bySubject.set(item.subjectId, course);
  }
  const today = localDay();
  const nextWeek = shiftDay(today, 6);
  const open = items.filter((item) => item.status !== 'completed');
  const upcoming = open.filter((item) => item.status !== 'overdue').sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const term = query.get('semesterId');
  const completions = planner.listDeadlines(uid, new URLSearchParams(term ? { semesterId: term, status: 'completed' } : { status: 'completed' }));
  const activity = new Map();
  for (const item of completions) {
    const key = localDay(Date.parse(item.completedAt));
    activity.set(key, (activity.get(key) ?? 0) + 1);
  }
  let streak = 0;
  const last = activity.has(today) ? today : shiftDay(today, -1);
  while (activity.has(shiftDay(last, -streak))) streak++;
  const monday = shiftDay(today, -((new Date(today + 'T00:00Z').getUTCDay() + 6) % 7));
  const weeks = Array.from({ length: 6 }, (_, index) => {
    const start = shiftDay(monday, (index - 5) * 7);
    const end = shiftDay(start, 6);
    const week = items.filter((item) => item.due.slice(0, 10) >= start && item.due.slice(0, 10) <= end);
    return { start, end, total: week.length, completed: week.filter((item) => item.status === 'completed').length };
  });
  return {
    total: items.length, counts, onTime, late: counts.completed - onTime,
    dueToday: open.filter((item) => item.due.slice(0, 10) === today).length,
    dueInSevenDays: upcoming.filter((item) => item.due.slice(0, 10) <= nextWeek).length,
    recommendations: [...open].sort((a, b) => b.score - a.score || a.dueAt.localeCompare(b.dueAt)).slice(0, 3),
    upcoming: upcoming.slice(0, 5), subjects: [...bySubject.values()].sort((a, b) => b.total - a.total),
    streak, weeks,
    activity: Array.from({ length: 35 }, (_, index) => {
      const day = shiftDay(today, index - 34);
      return { day, count: activity.get(day) ?? 0 };
    }),
  };
}

export function reminders(db, planner, uid) {
  const settings = db.prepare('SELECT notifications_enabled AS enabled FROM students WHERE id = ?').get(uid);
  if (!settings.enabled) return { unread: 0, items: [] };
  const archived = new Set(planner.semesters(uid).filter((term) => term.state === 'archived').map((term) => term.id));
  const read = new Set(db.prepare('SELECT deadline_id AS id, due_at AS dueAt FROM notification_reads WHERE student_id = ?')
    .all(uid).map((row) => `${row.id}:${row.dueAt}`));
  const now = Date.now();
  const rows = planner.listDeadlines(uid, new URLSearchParams({ status: 'open' }))
    .filter((item) => !archived.has(item.semesterId) && Date.parse(item.dueAt) - now <= item.reminderDays * DAY)
    .map((item) => ({
      id: item.id, title: item.title, subject: item.subjectName, due: item.due, dueAt: item.dueAt,
      level: Date.parse(item.dueAt) < now ? 'overdue' : Date.parse(item.dueAt) - now <= DAY ? 'urgent' : 'soon',
      read: read.has(`${item.id}:${item.dueAt}`),
    }));
  return { unread: rows.filter((item) => !item.read).length, items: rows };
}

export function markReminders(db, planner, uid, id) {
  const rows = reminders(db, planner, uid).items;
  const selected = id === undefined ? rows : rows.filter((item) => item.id === v.id(id));
  if (id !== undefined && selected.length === 0) v.reject('Không tìm thấy thông báo.', 404);
  const record = db.prepare('INSERT OR IGNORE INTO notification_reads VALUES (?, ?, ?)');
  for (const item of selected) record.run(uid, item.id, item.dueAt);
  return reminders(db, planner, uid);
}

const csvCell = (cell) => {
  let value = String(cell ?? '');
  if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(value)) value = "'" + value;
  return '"' + value.replaceAll('"', '""') + '"';
};
const typeNames = { assignment: 'Bài tập', project: 'Đồ án', quiz: 'Kiểm tra', exam: 'Thi', presentation: 'Thuyết trình' };
const statusNames = { pending: 'Chưa làm', in_progress: 'Đang làm', completed: 'Hoàn thành', overdue: 'Quá hạn' };
const priorityNames = { low: 'Thấp', medium: 'Trung bình', high: 'Cao' };
const escapeIcs = (value) => value.replaceAll('\\', '\\\\').replace(/\r?\n|\r/g, '\\n').replaceAll(';', '\\;').replaceAll(',', '\\,');
const icsDate = (value) => value.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

function foldLine(line) {
  let result = '';
  let bytes = 0;
  for (const ch of line) {
    const length = Buffer.byteLength(ch);
    if (bytes + length > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += ch;
    bytes += length;
  }
  return result;
}

export function exportData(planner, uid, format, profile) {
  const deadlines = planner.listDeadlines(uid);
  if (format === 'json') {
    return { type: 'application/json; charset=utf-8', body: JSON.stringify({
      version: 1, exportedAt: new Date().toISOString(), profile,
      semesters: planner.semesters(uid), subjects: planner.subjects(uid, new URLSearchParams()),
      deadlines: deadlines.map((item) => planner.deadline(uid, item.id)), events: planner.events(uid),
    }, null, 2) };
  }
  if (format === 'csv') {
    const rows = [['Tiêu đề', 'Môn học', 'Loại', 'Hạn nộp (UTC+7)', 'Ưu tiên', 'Trạng thái', 'Tiến độ (%)'],
      ...deadlines.map((item) => [item.title, item.subjectName, typeNames[item.type], item.due, priorityNames[item.priority], statusNames[item.status], item.progress])];
    return { type: 'text/csv; charset=utf-8', body: '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') };
  }
  const stamp = icsDate(new Date().toISOString());
  const items = [
    ...deadlines.map((item) => ({ id: `deadline-${item.id}`, title: item.title, start: item.dueAt, description: item.description })),
    ...planner.events(uid).map((item) => ({ id: `event-${item.id}`, title: item.title, start: item.startAt, end: item.endAt, location: item.location })),
  ];
  const terms = new Map(planner.semesters(uid).map((term) => [term.id, term]));
  for (const course of planner.subjects(uid, new URLSearchParams())) {
    const term = terms.get(course.semesterId);
    const weekday = new Date(term.start + 'T00:00Z').getUTCDay() || 7;
    for (const slot of course.slots) {
      const day = shiftDay(term.start, (slot.weekday - weekday + 7) % 7);
      if (day > term.end) continue;
      const at = (time) => new Date(day + 'T' + time + ':00+07:00').toISOString();
      items.push({ id: `class-${course.id}-${slot.weekday}-${slot.start}`, title: course.name, start: at(slot.start),
        end: at(slot.end), location: slot.location, until: new Date(Date.parse(dayStart(shiftDay(term.end, 1))) - 1000).toISOString() });
    }
  }
  const calendar = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UniPlan//Lich hoc tap//VI', 'CALSCALE:GREGORIAN'];
  for (const entry of items) {
    calendar.push('BEGIN:VEVENT', `UID:${uid}-${entry.id}@uniplan.local`, `DTSTAMP:${stamp}`,
      `DTSTART:${icsDate(entry.start)}`, `SUMMARY:${escapeIcs(entry.title)}`);
    if (entry.end) calendar.push(`DTEND:${icsDate(entry.end)}`);
    if (entry.until) calendar.push(`RRULE:FREQ=WEEKLY;UNTIL=${icsDate(entry.until)}`);
    if (entry.description) calendar.push(`DESCRIPTION:${escapeIcs(entry.description)}`);
    if (entry.location) calendar.push(`LOCATION:${escapeIcs(entry.location)}`);
    calendar.push('END:VEVENT');
  }
  calendar.push('END:VCALENDAR');
  return { type: 'text/calendar; charset=utf-8', body: calendar.map(foldLine).join('\r\n') + '\r\n' };
}
