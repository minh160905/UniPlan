import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { DAY, localDay, localTime, transaction } from './storage.mjs';
import * as v from './validation.mjs';

const types = { 'Bài tập': 'assignment', Project: 'project', 'Kiểm tra': 'quiz', Thi: 'exam', 'Thuyết trình': 'presentation' };
const priorities = { Thấp: 'low', 'Trung bình': 'medium', Cao: 'high' };

export function importDemo(db, uid, seedPath) {
  if (db.prepare("SELECT 1 FROM imports WHERE student_id = ? AND source = 'demo'").get(uid)) {
    v.reject('Tài khoản này đã nạp bộ dữ liệu mẫu.', 409);
  }
  const seed = new DatabaseSync(seedPath, { readOnly: true });
  try {
    return transaction(db, () => {
      db.prepare("INSERT INTO imports VALUES (?, 'demo')").run(uid);
      const demoSemester = seed.prepare("SELECT start_date FROM semesters WHERE student_id = 1 AND state = 'current'").get();
      const base = Date.parse(demoSemester.start_date + 'T00:00Z') + 74 * DAY;
      const offset = Date.parse(localDay() + 'T00:00Z') - base;
      const shift = (value) => new Date(Date.parse(value) + offset).toISOString();
      const terms = new Map();
      const subjects = new Map();
      const hasActive = db.prepare("SELECT 1 FROM semesters WHERE student_id = ? AND state = 'current'").get(uid);
      const addTerm = db.prepare('INSERT INTO semesters (student_id,name,start_date,end_date,state) VALUES (?,?,?,?,?)');
      for (const row of seed.prepare('SELECT * FROM semesters WHERE student_id = 1 ORDER BY start_date').all()) {
        const state = hasActive && row.state === 'current' ? 'upcoming' : row.state;
        const baseName = `Mẫu · ${row.name}`;
        let name = baseName;
        let serial = 1;
        while (db.prepare('SELECT 1 FROM semesters WHERE student_id = ? AND name = ?').get(uid, name)) name = `${baseName} (${++serial})`;
        terms.set(row.id, addTerm.run(uid, name, shift(row.start_date).slice(0, 10), shift(row.end_date).slice(0, 10), state).lastInsertRowid);
      }
      const addSubject = db.prepare('INSERT INTO subjects VALUES (?,?,?,?,?,?,?,?,?)');
      const addSlot = db.prepare('INSERT INTO class_slots (subject_id,weekday,starts_at,ends_at,delivery,location) VALUES (?,?,?,?,?,?)');
      const seedSlots = seed.prepare('SELECT * FROM class_slots WHERE subject_id = ?');
      for (const row of seed.prepare('SELECT * FROM subjects WHERE student_id = 1').all()) {
        const sid = randomUUID();
        subjects.set(row.id, sid);
        addSubject.run(sid, uid, terms.get(row.semester_id), row.code, row.name, row.lecturer, row.location, row.color, row.note);
        for (const slot of seedSlots.all(row.id)) addSlot.run(sid, slot.weekday, slot.starts_at, slot.ends_at, slot.delivery, slot.location);
      }
      const addDeadline = db.prepare(`INSERT INTO deadlines
        (student_id,semester_id,subject_id,title,description,type,due_at,priority,progress,estimated_hours,reminder_days,resource_url,completed_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      const addCheck = db.prepare('INSERT INTO checklist_items VALUES (?,?,?,?)');
      const seedChecks = seed.prepare('SELECT * FROM checklist_items WHERE deadline_id = ?');
      const tasks = seed.prepare('SELECT * FROM deadlines WHERE student_id = 1').all();
      for (const row of tasks) {
        const result = addDeadline.run(uid, terms.get(row.semester_id), subjects.get(row.subject_id), row.title, row.description,
          row.type, shift(row.due_at), row.priority, row.progress, row.estimated_hours, row.reminder_days, row.resource_url,
          row.completed_at ? shift(row.completed_at) : null);
        for (const step of seedChecks.all(row.id)) addCheck.run(result.lastInsertRowid, step.position, step.title, step.done);
      }
      const addEvent = db.prepare('INSERT INTO calendar_events (student_id,semester_id,subject_id,title,kind,starts_at,ends_at,location) VALUES (?,?,?,?,?,?,?,?)');
      const events = seed.prepare('SELECT * FROM calendar_events WHERE student_id = 1').all();
      for (const row of events) addEvent.run(uid, terms.get(row.semester_id), subjects.get(row.subject_id), row.title,
        row.kind, shift(row.starts_at), shift(row.ends_at), row.location);
      return { semesters: terms.size, subjects: subjects.size, deadlines: tasks.length, events: events.length };
    });
  } finally {
    seed.close();
  }
}

export function importBrowser(db, planner, uid, input) {
  const rows = v.records(input.deadlines, 'Deadline cũ', 1000).map(v.object);
  const courses = v.records(input.subjects, 'Môn học cũ', 50).map(v.object);
  if (!rows.length) v.reject('Không tìm thấy deadline trong bản cũ.');
  const dates = rows.map((row) => localTime(v.dateTime(row.due)).slice(0, 10)).sort();
  return transaction(db, () => {
    if (db.prepare("SELECT 1 FROM imports WHERE student_id = ? AND source = 'browser'").get(uid)) v.reject('Tài khoản đã nhập dữ liệu trình duyệt.', 409);
    db.prepare("INSERT INTO imports VALUES (?, 'browser')").run(uid);
    const baseName = 'Dữ liệu từ trình duyệt';
    const taken = new Set(planner.semesters(uid).map((term) => term.name));
    let name = baseName;
    let serial = 1;
    while (taken.has(name)) name = `${baseName} (${++serial})`;
    const state = planner.semesters(uid).some((term) => term.state === 'current') ? 'archived' : 'current';
    const term = planner.saveSemester(uid, { name, start: dates[0], end: dates.at(-1), state });
    const keys = new Map();
    for (const row of courses) {
      const course = planner.saveSubject(uid, { ...row, semesterId: term.id, location: row.room });
      keys.set(row.id, course.id);
    }
    for (const row of rows) {
      if (!keys.has(row.subject)) v.reject('Có deadline tham chiếu đến môn học không tồn tại.');
      const item = planner.saveDeadline(uid, { subjectId: keys.get(row.subject), title: row.title, description: row.description,
        type: types[row.type], dueAt: row.due, priority: priorities[row.priority], progress: row.progress,
        estimatedHours: row.hours, reminderDays: row.reminder, resourceUrl: row.resourceUrl });
      const list = v.records(row.checklist ?? [], 'Checklist');
      if (list.length) {
        const insertStep = db.prepare('INSERT INTO checklist_items VALUES (?, ?, ?, ?)');
        list.forEach((step, index) => {
          v.object(step);
          insertStep.run(item.id, index + 1, v.string(step.text, 'Bước checklist', 180), Number(v.boolean(step.done, 'Trạng thái checklist')));
        });
      }
      if (item.progress === 100 && row.completedAt) {
        db.prepare('UPDATE deadlines SET completed_at = ? WHERE id = ?').run(v.dateTime(row.completedAt), item.id);
      }
    }
    return { semesterId: term.id, deadlines: rows.length };
  });
}
