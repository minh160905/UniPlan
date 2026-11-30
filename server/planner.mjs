import { randomUUID } from 'node:crypto';
import { DAY, dayStart, localDay, localTime, shiftDay, transaction } from './storage.mjs';
import * as v from './validation.mjs';

const semesterStates = ['current', 'upcoming', 'archived'];
const deadlineTypes = ['assignment', 'project', 'quiz', 'exam', 'presentation'];
const priorities = ['low', 'medium', 'high'];
const statuses = ['pending', 'in_progress', 'completed', 'overdue'];
const eventKinds = ['exam', 'review', 'consultation', 'workshop'];
const weights = { low: 1, medium: 2, high: 3 };
const priorityScore = (item, now) => {
  const hours = (Date.parse(item.dueAt) - now) / 3_600_000;
  const urgency = hours <= 0 ? 10 : hours < 24 ? 8 : hours < 72 ? 5 : 2;
  return Math.round(weights[item.priority] * 3 + urgency * 2 + (100 - item.progress) / 20
    + Math.min(3, item.estimatedHours * (100 - item.progress) / 400));
};

function checklists(input) {
  return v.records(input, 'Checklist').map((entry) => {
    v.object(entry);
    return { text: v.string(entry.text, 'Nội dung checklist', 180), done: v.boolean(entry.done ?? false, 'Trạng thái checklist') };
  });
}

export function createPlanner(db) {
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const find = (sql, ...args) => get(sql, ...args) ?? v.reject('Không tìm thấy bản ghi.', 404);
  const semesterFields = `h.id, h.name, h.start_date AS start, h.end_date AS end, h.state,
    (SELECT COUNT(*) FROM subjects s WHERE s.semester_id = h.id) AS subjectCount,
    (SELECT COUNT(*) FROM deadlines d WHERE d.semester_id = h.id) AS deadlineCount,
    (SELECT COUNT(*) FROM deadlines d WHERE d.semester_id = h.id AND d.completed_at IS NOT NULL) AS completedCount`;
  const semesters = (uid) => all(`SELECT ${semesterFields} FROM semesters h WHERE h.student_id = ?
    ORDER BY h.state = 'current' DESC, h.start_date DESC, h.id DESC`, uid);
  const semester = (uid, id) => find(`SELECT ${semesterFields} FROM semesters h WHERE h.student_id = ? AND h.id = ?`, uid, v.id(id));
  const subjectFields = 'id, semester_id AS semesterId, name, code, lecturer, location, color, note';
  const slots = (sid) => all('SELECT weekday, starts_at AS start, ends_at AS end, delivery, location FROM class_slots WHERE subject_id = ? ORDER BY weekday, starts_at', sid);
  const subject = (uid, sid) => {
    const row = find(`SELECT ${subjectFields} FROM subjects WHERE student_id = ? AND id = ?`, uid, sid);
    return { ...row, slots: slots(sid) };
  };
  const subjects = (uid, query) => {
    const term = query.get('semesterId');
    if (term) semester(uid, term);
    const rows = all(`SELECT ${subjectFields} FROM subjects WHERE student_id = ?
      ${term ? 'AND semester_id = ?' : ''} ORDER BY name COLLATE NOCASE`, uid, ...(term ? [v.id(term)] : []));
    const termSearch = (query.get('search') || '').trim().toLocaleLowerCase('vi-VN');
    return rows.filter((row) => (row.name + ' ' + row.code).toLocaleLowerCase('vi-VN').includes(termSearch))
      .map((row) => ({ ...row, slots: slots(row.id) }));
  };
  const deadlineFields = `d.id, d.semester_id AS semesterId, d.subject_id AS subjectId, d.title, d.description,
    d.type, d.due_at AS dueAt, d.priority, d.progress, d.estimated_hours AS estimatedHours, d.reminder_days AS reminderDays,
    d.resource_url AS resourceUrl, d.completed_at AS completedAt, d.status, d.on_time AS onTime,
    s.name AS subjectName, s.color, s.code AS subjectCode`;
  const deadlineSelect = `SELECT ${deadlineFields} FROM deadline_overview d JOIN subjects s ON s.id = d.subject_id`;
  const enrichDeadline = (row, now = Date.now()) => ({
    ...row, due: localTime(row.dueAt),
    onTime: row.onTime === null ? null : Boolean(row.onTime),
    score: priorityScore(row, now),
  });
  const getChecklist = (id) => all('SELECT title AS text, done FROM checklist_items WHERE deadline_id = ? ORDER BY position', id)
    .map(({ text, done }) => ({ text, done: Boolean(done) }));
  const deadline = (uid, id) => {
    const row = find(`${deadlineSelect} WHERE d.student_id = ? AND d.id = ?`, uid, v.id(id));
    return { ...enrichDeadline(row), checklist: getChecklist(row.id) };
  };
  const eventFields = `e.id, e.semester_id AS semesterId, e.subject_id AS subjectId, e.title, e.kind, e.location,
    e.starts_at AS startAt, e.ends_at AS endAt, s.name AS subjectName, s.color`;
  const eventSelect = `SELECT ${eventFields} FROM calendar_events e JOIN subjects s ON s.id = e.subject_id`;
  const enrichEvent = (row) => ({ ...row, start: localTime(row.startAt), end: localTime(row.endAt) });
  const event = (uid, id) => enrichEvent(find(`${eventSelect} WHERE e.student_id = ? AND e.id = ?`, uid, v.id(id)));

  function saveSemester(uid, input, current = {}) {
    const name = v.string(input.name ?? current.name, 'Tên học kỳ', 120);
    const start = v.date(input.start ?? current.start);
    const end = v.date(input.end ?? current.end);
    const state = v.option(input.state ?? current.state ?? 'upcoming', 'Trạng thái học kỳ', semesterStates);
    if (end < start) v.reject('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
    const result = transaction(db, () => {
      if (get('SELECT 1 FROM semesters WHERE student_id = ? AND name = ? AND id != ?', uid, name, current.id ?? 0)) v.reject('Tên học kỳ đã tồn tại.', 409);
      if (state === 'current') run("UPDATE semesters SET state = 'archived' WHERE student_id = ? AND state = 'current' AND id != ?", uid, current.id ?? 0);
      if (current.id) {
        run('UPDATE semesters SET name = ?, start_date = ?, end_date = ?, state = ? WHERE student_id = ? AND id = ?', name, start, end, state, uid, current.id);
        return current.id;
      }
      return run('INSERT INTO semesters (student_id,name,start_date,end_date,state) VALUES (?, ?, ?, ?, ?)', uid, name, start, end, state).lastInsertRowid;
    });
    return semester(uid, result);
  }

  function saveSubject(uid, input, current = {}) {
    const term = semester(uid, input.semesterId ?? current.semesterId).id;
    const code = v.string(input.code ?? current.code, 'Mã môn học', 40).toUpperCase();
    const name = v.string(input.name ?? current.name, 'Tên môn học', 120);
    const lecturer = v.string(input.lecturer ?? current.lecturer ?? '', 'Giảng viên', 120, 0);
    const location = v.string(input.location ?? current.location ?? '', 'Phòng học', 250, 0);
    const color = v.string(input.color ?? current.color ?? '#6366f1', 'Màu môn học', 7);
    if (!/^#[0-9a-f]{6}$/i.test(color)) v.reject('Màu môn học phải có định dạng #RRGGBB.');
    const note = v.string(input.note ?? current.note ?? '', 'Ghi chú', 2000, 0);
    const schedule = v.records(input.slots ?? current.slots ?? [], 'Lịch học', 20).map((entry) => {
      v.object(entry);
      const weekday = v.number(entry.weekday, 'Thứ', 1, 7);
      const start = v.time(entry.start);
      const end = v.time(entry.end);
      if (end <= start) v.reject('Giờ kết thúc phải sau giờ bắt đầu.');
      const delivery = v.option(entry.delivery ?? 'campus', 'Hình thức lớp học', ['campus', 'online', 'hybrid']);
      return { weekday, start, end, delivery, location: v.string(entry.location ?? location, 'Vị trí buổi học', 250, 0) };
    }).sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
    if (schedule.some((slot, index) => index && schedule[index - 1].weekday === slot.weekday && schedule[index - 1].end > slot.start)) {
      v.reject('Các buổi học của môn này bị trùng giờ.');
    }
    if (current.id && current.semesterId !== term) v.reject('Học kỳ của môn học được cố định sau khi tạo.');
    const sid = current.id ?? randomUUID();
    transaction(db, () => {
      if (get('SELECT 1 FROM subjects WHERE student_id = ? AND semester_id = ? AND code = ? AND id != ?', uid, term, code, sid)) v.reject('Mã môn học đã tồn tại trong học kỳ.', 409);
      if (current.id) {
        run('UPDATE subjects SET code=?, name=?, lecturer=?, location=?, color=?, note=? WHERE student_id=? AND id=?', code, name, lecturer, location, color, note, uid, sid);
        run('DELETE FROM class_slots WHERE subject_id = ?', sid);
      } else {
        run('INSERT INTO subjects VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', sid, uid, term, code, name, lecturer, location, color, note);
      }
      for (const slot of schedule) {
        run('INSERT INTO class_slots (subject_id,weekday,starts_at,ends_at,delivery,location) VALUES (?,?,?,?,?,?)',
          sid, slot.weekday, slot.start, slot.end, slot.delivery, slot.location);
      }
    });
    return subject(uid, sid);
  }

  function replaceChecklist(id, list) {
    run('DELETE FROM checklist_items WHERE deadline_id = ?', id);
    list.forEach((step, index) => run('INSERT INTO checklist_items VALUES (?, ?, ?, ?)', id, index + 1, step.text, Number(step.done)));
  }

  function saveDeadline(uid, input, current = {}) {
    const course = subject(uid, v.string(input.subjectId ?? current.subjectId, 'Môn học', 120));
    const title = v.string(input.title ?? current.title, 'Tiêu đề deadline', 200);
    const description = v.string(input.description ?? current.description ?? '', 'Mô tả', 4000, 0);
    const type = v.option(input.type ?? current.type ?? 'assignment', 'Loại deadline', deadlineTypes);
    const due = v.dateTime(input.dueAt ?? current.dueAt);
    const priority = v.option(input.priority ?? current.priority ?? 'medium', 'Mức ưu tiên', priorities);
    const hours = v.number(input.estimatedHours ?? current.estimatedHours ?? 1, 'Số giờ dự kiến', 0.25, 500, false);
    const defaultReminder = get('SELECT reminder_days FROM students WHERE id = ?', uid).reminder_days;
    const reminder = v.option(input.reminderDays ?? current.reminderDays ?? defaultReminder, 'Mốc nhắc việc', [1, 3, 7]);
    const resource = v.link(Object.hasOwn(input, 'resourceUrl') ? input.resourceUrl : current.resourceUrl);
    const list = input.checklist === undefined ? undefined : checklists(input.checklist);
    const manualProgress = v.number(input.progress ?? current.progress ?? 0, 'Tiến độ', 0, 100);
    const progress = list?.length
      ? Math.round(100 * list.filter((step) => step.done).length / list.length)
      : manualProgress;
    const finished = progress === 100 ? current.completedAt ?? new Date().toISOString() : null;
    const id = transaction(db, () => {
      const args = [course.semesterId, course.id, title, description, type, due, priority, progress, hours, reminder, resource, finished];
      const deadlineId = current.id ?? run(`INSERT INTO deadlines
        (student_id,semester_id,subject_id,title,description,type,due_at,priority,progress,estimated_hours,reminder_days,resource_url,completed_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, uid, ...args).lastInsertRowid;
      if (current.id) run(`UPDATE deadlines SET semester_id=?,subject_id=?,title=?,description=?,type=?,due_at=?,priority=?,
        progress=?,estimated_hours=?,reminder_days=?,resource_url=?,completed_at=? WHERE student_id=? AND id=?`, ...args, uid, deadlineId);
      if (list) replaceChecklist(deadlineId, list);
      else if (progress === 100 || current.progress === 100) {
        run('UPDATE checklist_items SET done = ? WHERE deadline_id = ?', Number(progress === 100), deadlineId);
      }
      return deadlineId;
    });
    return deadline(uid, id);
  }

  function changeStatus(uid, id, input) {
    const current = deadline(uid, id);
    const selected = v.option(input.status, 'Trạng thái', ['pending', 'in_progress', 'completed']);
    const progress = selected === 'completed' ? 100 : selected === 'pending' ? 0
      : v.number(input.progress ?? Math.min(99, Math.max(1, current.progress)), 'Tiến độ', 1, 99);
    const updated = transaction(db, () => {
      run('UPDATE deadlines SET progress = ?, completed_at = ? WHERE student_id = ? AND id = ?',
        progress, progress === 100 ? current.completedAt ?? new Date().toISOString() : null, uid, current.id);
      if (selected !== 'in_progress') run('UPDATE checklist_items SET done = ? WHERE deadline_id = ?', Number(selected === 'completed'), current.id);
      else if (current.progress === 100) run('UPDATE checklist_items SET done = 0 WHERE deadline_id = ?', current.id);
      return deadline(uid, current.id);
    });
    return updated;
  }

  function listDeadlines(uid, query = new URLSearchParams()) {
    const where = ['d.student_id = ?'];
    const values = [uid];
    const add = (sql, value) => { where.push(sql); values.push(value); };
    const term = query.get('semesterId');
    if (term) add('d.semester_id = ?', semester(uid, term).id);
    const course = query.get('subjectId');
    if (course) add('d.subject_id = ?', subject(uid, course).id);
    for (const [key, allowed] of [['type', deadlineTypes], ['priority', priorities], ['status', [...statuses, 'open']]]) {
      const value = query.get(key);
      if (!value) continue;
      v.option(value, key, allowed);
      if (key === 'status' && value === 'open') where.push("d.status != 'completed'");
      else add(`d.${key} = ?`, value);
    }
    const day = localDay();
    const period = query.get('period');
    const from = period ? day : query.get('from');
    const to = period === 'today' ? day : period === 'next7' ? shiftDay(day, 6) : query.get('to');
    if (period) v.option(period, 'Khoảng thời gian', ['today', 'next7']);
    if (from) add('d.due_at >= ?', dayStart(v.date(from)));
    if (to) add('d.due_at < ?', dayStart(shiftDay(v.date(to), 1)));
    if (from && to && from > to) v.reject('Khoảng ngày không hợp lệ.');
    const text = (query.get('search') || '').trim().toLocaleLowerCase('vi-VN');
    const now = Date.now();
    const sort = v.option(query.get('sort') || 'due', 'Sắp xếp', ['due', 'priority', 'progress', 'smart']);
    const items = all(`${deadlineSelect} WHERE ${where.join(' AND ')} ORDER BY d.due_at, d.id`, ...values)
      .filter((row) => `${row.title} ${row.subjectName} ${row.subjectCode}`.toLocaleLowerCase('vi-VN').includes(text))
      .map((row) => enrichDeadline(row, now));
    if (sort === 'priority') items.sort((a, b) => weights[b.priority] - weights[a.priority]);
    if (sort === 'progress') items.sort((a, b) => b.progress - a.progress);
    if (sort === 'smart') items.sort((a, b) => b.score - a.score);
    return items;
  }

  function saveEvent(uid, input, current = {}) {
    const course = subject(uid, v.string(input.subjectId ?? current.subjectId, 'Môn học', 120));
    const title = v.string(input.title ?? current.title, 'Tên sự kiện', 170);
    const kind = v.option(input.kind ?? current.kind, 'Loại sự kiện', eventKinds);
    const start = v.dateTime(input.startAt ?? current.startAt);
    const end = v.dateTime(input.endAt ?? current.endAt);
    const location = v.string(input.location ?? current.location ?? '', 'Vị trí sự kiện', 250, 0);
    if (end <= start) v.reject('Thời gian kết thúc phải sau thời gian bắt đầu.');
    const args = [course.semesterId, course.id, title, kind, start, end, location];
    if (current.id) {
      run('UPDATE calendar_events SET semester_id=?, subject_id=?, title=?, kind=?, starts_at=?, ends_at=?, location=? WHERE student_id=? AND id=?', ...args, uid, current.id);
      return event(uid, current.id);
    }
    const result = run('INSERT INTO calendar_events (student_id,semester_id,subject_id,title,kind,starts_at,ends_at,location) VALUES (?,?,?,?,?,?,?,?)', uid, ...args);
    return event(uid, result.lastInsertRowid);
  }

  function calendar(uid, query) {
    const start = v.date(query.get('from'));
    const end = v.date(query.get('to'));
    const days = (Date.parse(end) - Date.parse(start)) / DAY + 1;
    if (days < 1 || days > 100) v.reject('Khoảng lịch phải từ 1 đến 100 ngày.');
    const term = query.get('semesterId');
    const args = term ? [semester(uid, term).id] : [];
    const events = all(`${eventSelect} WHERE e.student_id = ? AND e.starts_at < ? AND e.ends_at > ?
      ${term ? 'AND e.semester_id = ?' : ''}`, uid, dayStart(shiftDay(end, 1)), dayStart(start), ...args)
      .map((row) => ({ ...enrichEvent(row), category: 'event' }));
    const weekly = all(`SELECT c.*, s.name, s.color, h.start_date, h.end_date FROM class_slots c
      JOIN subjects s ON s.id = c.subject_id JOIN semesters h ON h.id = s.semester_id
      WHERE s.student_id = ? AND h.end_date >= ? AND h.start_date <= ? ${term ? 'AND h.id = ?' : ''}`, uid, start, end, ...args);
    for (let i = 0; i < days; i++) {
      const day = shiftDay(start, i);
      const weekday = new Date(day + 'T00:00Z').getUTCDay() || 7;
      for (const row of weekly) {
        if (row.weekday !== weekday || day < row.start_date || day > row.end_date) continue;
        events.push({ id: `class-${row.id}-${day}`, category: 'class', title: row.name, color: row.color,
          subjectId: row.subject_id, start: `${day}T${row.starts_at}`, end: `${day}T${row.ends_at}`,
          delivery: row.delivery, location: row.location });
      }
    }
    const filter = new URLSearchParams({ from: start, to: end });
    if (term) filter.set('semesterId', term);
    for (const item of listDeadlines(uid, filter)) events.push({ ...item, category: 'deadline', start: item.due });
    return events.sort((a, b) => a.start.localeCompare(b.start));
  }

  const remove = (table, row, uid) => run(`DELETE FROM ${table} WHERE id = ? AND student_id = ?`, row.id, uid);
  const events = (uid) => all(`${eventSelect} WHERE e.student_id = ? ORDER BY e.starts_at, e.id`, uid).map(enrichEvent);
  return {
    semesters, semester, saveSemester, deleteSemester: (uid, id) => remove('semesters', semester(uid, id), uid),
    subjects, subject, saveSubject, deleteSubject: (uid, sid) => remove('subjects', subject(uid, sid), uid),
    listDeadlines, deadline, saveDeadline, changeStatus, deleteDeadline: (uid, id) => remove('deadlines', deadline(uid, id), uid),
    duplicate(uid, id) {
      const item = deadline(uid, id);
      return saveDeadline(uid, { ...item, title: `${item.title.slice(0, 187)} (bản sao)`, progress: 0,
        checklist: item.checklist.map(({ text }) => ({ text, done: false })) });
    },
    saveChecklist: (uid, id, input) => saveDeadline(uid, { checklist: v.records(input.checklist, 'Checklist') }, deadline(uid, id)),
    event, events, saveEvent, deleteEvent: (uid, id) => remove('calendar_events', event(uid, id), uid),
    calendar,
  };
}
