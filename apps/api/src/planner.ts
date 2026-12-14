import { randomUUID } from "node:crypto";
import {
  DAY,
  dayStart,
  localDay,
  localTime,
  shiftDay,
  transaction,
} from "./storage.js";
import type {
  CalendarItem,
  CalendarClass,
  CalendarEvent,
  ChecklistItem,
  ClassSlot,
  Deadline,
  DeadlineDetail,
  Semester,
  Subject,
} from "@uniplan/contracts";
import type { Database, SQLValue } from "./storage.js";
import type { classSlots } from "./db/schema.js";
type DeadlineRow = Omit<Deadline, "due" | "score">;
type EventRow = Omit<CalendarEvent, "start" | "end">;
type Weekly = typeof classSlots.$inferSelect & {
  name: string;
  color: string;
  start_date: string;
  end_date: string;
  subject_version: number;
};
type Input = Record<string, unknown>;
import * as v from "./validation.js";
import { listClassExceptions } from './class-exceptions.js';
const semesterStates = ["current", "upcoming", "archived"] as const;
const deadlineTypes = [
  "assignment",
  "project",
  "quiz",
  "exam",
  "presentation",
] as const;
const priorities = ["low", "medium", "high"] as const;
const statuses = ["pending", "in_progress", "completed", "overdue"] as const;
const eventKinds = ["exam", "review", "consultation", "workshop"] as const;
const weights = { low: 1, medium: 2, high: 3 };
const priorityScore = (
  item: Pick<Deadline, "dueAt" | "priority" | "progress" | "estimatedHours">,
  now: number,
) => {
  const hours = (Date.parse(item.dueAt) - now) / 3600000;
  const urgency = hours <= 0 ? 10 : hours < 24 ? 8 : hours < 72 ? 5 : 2;
  return Math.round(
    weights[item.priority] * 3 +
      urgency * 2 +
      (100 - item.progress) / 20 +
      Math.min(3, (item.estimatedHours * (100 - item.progress)) / 400),
  );
};
function checklists(input: unknown): ChecklistItem[] {
  return v.records(input, "Checklist").map((entry) => {
    const row = v.object(entry);
    return {
      text: v.string(row.text, "Nội dung checklist", 180),
      done: v.boolean(row.done ?? false, "Trạng thái checklist"),
    };
  });
}
export function createPlanner(db: Database) {
  const all = <T extends object = Record<string, unknown>>(
    sql: string,
    ...args: SQLValue[]
  ) => db.all<T>(sql, ...args);
  const get = <T extends object = Record<string, unknown>>(
    sql: string,
    ...args: SQLValue[]
  ) => db.get<T>(sql, ...args);
  const run = (sql: string, ...args: SQLValue[]) => db.run(sql, ...args);
  const find = async <T extends object>(
    sql: string,
    ...args: SQLValue[]
  ): Promise<T> =>
    (await get<T>(sql, ...args)) ?? v.reject("Không tìm thấy bản ghi.", 404);
  const semesterFields = `h.id, h.version, h.name, h.start_date AS start, h.end_date AS end, h.state,
    (SELECT COUNT(*) FROM subjects s WHERE s.semester_id = h.id) AS "subjectCount",
    (SELECT COUNT(*) FROM deadlines d WHERE d.semester_id = h.id) AS "deadlineCount",
    (SELECT COUNT(*) FROM deadlines d WHERE d.semester_id = h.id AND d.completed_at IS NOT NULL) AS "completedCount"`;
  const semesters = async (uid: number) =>
    await all<Semester>(
      `SELECT ${semesterFields} FROM semesters h WHERE h.student_id = ?
    ORDER BY h.state = 'current' DESC, h.start_date DESC, h.id DESC`,
      uid,
    );
  const semester = async (uid: number, id: unknown) =>
    await find<Semester>(
      `SELECT ${semesterFields} FROM semesters h WHERE h.student_id = ? AND h.id = ?`,
      uid,
      v.id(id),
    );
  const requireSemesterId = async (uid: number, id: string) =>
    (await find<Pick<Semester, "id">>(
      "SELECT id FROM semesters WHERE student_id = ? AND id = ?",
      uid,
      v.id(id),
    )).id;
  const subjectFields =
    'id, version, semester_id AS "semesterId", name, code, lecturer, location, color, note';
  const slots = async (sid: string) =>
    await all<ClassSlot>(
      "SELECT weekday, starts_at AS start, ends_at AS end, delivery, location FROM class_slots WHERE subject_id = ? ORDER BY weekday, starts_at",
      sid,
    );
  const subject = async (uid: number, sid: string) => {
    const row = await find<Omit<Subject, "slots">>(
      `SELECT ${subjectFields} FROM subjects WHERE student_id = ? AND id = ?`,
      uid,
      sid,
    );
    return { ...row, slots: await slots(sid) };
  };
  const subjects = async (uid: number, query: URLSearchParams) => {
    const term = query.get("semesterId");
    if (term) await semester(uid, term);
    const rows = await all<Omit<Subject, "slots">>(
      `SELECT ${subjectFields} FROM subjects WHERE student_id = ?
      ${term ? "AND semester_id = ?" : ""} ORDER BY lower(name)`,
      uid,
      ...(term ? [v.id(term)] : []),
    );
    const termSearch = (query.get("search") || "")
      .trim()
      .toLocaleLowerCase("vi-VN");
    const result: Subject[] = [];
    for (const row of rows) {
      if ((row.name + ' ' + row.code).toLocaleLowerCase('vi-VN').includes(termSearch))
        result.push({ ...row, slots: await slots(row.id) });
    }
    return result;
  };
  const deadlineFields = `d.id, d.version, d.semester_id AS "semesterId", d.subject_id AS "subjectId", d.title, d.description,
    d.type, d.due_at AS "dueAt", d.priority, d.progress, d.estimated_hours AS "estimatedHours", d.reminder_days AS "reminderDays",
    d.resource_url AS "resourceUrl", d.completed_at AS "completedAt", d.status, d.on_time AS "onTime",
    s.name AS "subjectName", s.color, s.code AS "subjectCode"`;
  const deadlineSelect = `SELECT ${deadlineFields} FROM deadline_overview d JOIN subjects s ON s.id = d.subject_id`;
  const enrichDeadline = (row: DeadlineRow, now = Date.now()) => ({
    ...row,
    due: localTime(row.dueAt),
    onTime: row.onTime === null ? null : Boolean(row.onTime),
    score: priorityScore(row, now),
  });
  const getChecklist = (id: number) =>
    all<ChecklistItem>(
      "SELECT title AS text,done FROM checklist_items WHERE deadline_id=? ORDER BY position",
      id,
    );
  const deadline = async (uid: number, id: unknown) => {
    const row = await find<DeadlineRow>(
      `${deadlineSelect} WHERE d.student_id = ? AND d.id = ?`,
      uid,
      v.id(id),
    );
    return { ...enrichDeadline(row), checklist: await getChecklist(row.id) };
  };
  const eventFields = `e.id, e.version, e.semester_id AS "semesterId", e.subject_id AS "subjectId", e.title, e.kind, e.location,
    e.starts_at AS "startAt", e.ends_at AS "endAt", s.name AS "subjectName", s.color`;
  const eventSelect = `SELECT ${eventFields} FROM calendar_events e JOIN subjects s ON s.id = e.subject_id`;
  const enrichEvent = (row: EventRow) => ({
    ...row,
    start: localTime(row.startAt),
    end: localTime(row.endAt),
  });
  const event = async (uid: number, id: unknown) =>
    enrichEvent(
      await find<EventRow>(
        `${eventSelect} WHERE e.student_id = ? AND e.id = ?`,
        uid,
        v.id(id),
      ),
    );
  async function saveSemester(
    uid: number,
    input: Input,
    current: Partial<Semester> = {},
  ) {
    const name = v.string(input.name ?? current.name, "Tên học kỳ", 120);
    const start = v.date(input.start ?? current.start);
    const end = v.date(input.end ?? current.end);
    const state = v.option(
      input.state ?? current.state ?? "upcoming",
      "Trạng thái học kỳ",
      semesterStates,
    );
    if (end < start) v.reject("Ngày kết thúc phải từ ngày bắt đầu trở đi.");
    const result = await transaction(db, async () => {
      if (
        await get(
          "SELECT 1 FROM semesters WHERE student_id = ? AND name = ? AND id != ?",
          uid,
          name,
          current.id ?? 0,
        )
      )
        v.reject("Tên học kỳ đã tồn tại.", 409);
      if (state === "current")
        await run(
          "UPDATE semesters SET state = 'archived' WHERE student_id = ? AND state = 'current' AND id != ?",
          uid,
          current.id ?? 0,
        );
      if (current.id) {
        if ((start !== current.start || end !== current.end) && await get(
          `SELECT 1 FROM class_exceptions x JOIN subjects s ON s.id=x.subject_id
           WHERE s.student_id=? AND s.semester_id=? AND
           (x.original_date<? OR x.original_date>? OR x.change->>'date'<? OR x.change->>'date'>?)`,
          uid, current.id, start, end, start, end,
        )) v.reject('Khoảng ngày mới loại bỏ buổi đã đổi lịch. Hãy hoàn tác thay đổi đó trước.', 409);
        await run(
          "UPDATE semesters SET name = ?, start_date = ?, end_date = ?, state = ? WHERE student_id = ? AND id = ?",
          name,
          start,
          end,
          state,
          uid,
          current.id,
        );
        return current.id;
      }
      return (
        await run(
          "INSERT INTO semesters (student_id,name,start_date,end_date,state) VALUES (?, ?, ?, ?, ?)",
          uid,
          name,
          start,
          end,
          state,
        )
      ).lastInsertRowid;
    });
    return await semester(uid, result);
  }
  async function saveSubject(
    uid: number,
    input: Input,
    current: Partial<Subject> = {},
  ) {
    const term = (await semester(uid, input.semesterId ?? current.semesterId))
      .id;
    const code = v
      .string(input.code ?? current.code, "Mã môn học", 40)
      .toUpperCase();
    const name = v.string(input.name ?? current.name, "Tên môn học", 120);
    const lecturer = v.string(
      input.lecturer ?? current.lecturer ?? "",
      "Giảng viên",
      120,
      0,
    );
    const location = v.string(
      input.location ?? current.location ?? "",
      "Phòng học",
      250,
      0,
    );
    const color = v.string(
      input.color ?? current.color ?? "#6366f1",
      "Màu môn học",
      7,
    );
    if (!/^#[0-9a-f]{6}$/i.test(color))
      v.reject("Màu môn học phải có định dạng #RRGGBB.");
    const note = v.string(input.note ?? current.note ?? "", "Ghi chú", 2000, 0);
    const schedule = v
      .records(input.slots ?? current.slots ?? [], "Lịch học", 20)
      .map((entry) => {
        const row = v.object(entry);
        const weekday = v.number(row.weekday, "Thứ", 1, 7);
        const start = v.time(row.start);
        const end = v.time(row.end);
        if (end <= start) v.reject("Giờ kết thúc phải sau giờ bắt đầu.");
        const delivery = v.option(
          row.delivery ?? "campus",
          "Hình thức lớp học",
          ["campus", "online", "hybrid"],
        );
        return {
          weekday,
          start,
          end,
          delivery,
          location: v.string(
            row.location ?? location,
            "Vị trí buổi học",
            250,
            0,
          ),
        };
      })
      .sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
    if (
      schedule.some(
        (slot, index) =>
          index &&
          schedule[index - 1].weekday === slot.weekday &&
          schedule[index - 1].end > slot.start,
      )
    ) {
      v.reject("Các buổi học của môn này bị trùng giờ.");
    }
    if (current.id && current.semesterId !== term)
      v.reject("Học kỳ của môn học được cố định sau khi tạo.");
    const sid = current.id ?? randomUUID();
    await transaction(db, async () => {
      if (
        await get(
          "SELECT 1 FROM subjects WHERE student_id = ? AND semester_id = ? AND code = ? AND id != ?",
          uid,
          term,
          code,
          sid,
        )
      )
        v.reject("Mã môn học đã tồn tại trong học kỳ.", 409);
      if (current.id) {
        await run(
          "UPDATE subjects SET code=?, name=?, lecturer=?, location=?, color=?, note=? WHERE student_id=? AND id=?",
          code,
          name,
          lecturer,
          location,
          color,
          note,
          uid,
          sid,
        );
        for (const old of current.slots ?? []) {
          if (schedule.some(slot => slot.weekday === old.weekday && slot.start === old.start)) continue;
          if (await get('SELECT 1 FROM class_exceptions WHERE subject_id=? AND weekday=? AND slot_start=?', sid, old.weekday, old.start))
            v.reject('Buổi học này có thay đổi theo ngày. Hãy hoàn tác các thay đổi đó trong Lịch học trước khi bỏ hoặc đổi giờ bắt đầu của lịch tuần.', 409);
          await run('DELETE FROM class_slots WHERE subject_id=? AND weekday=? AND starts_at=?', sid, old.weekday, old.start);
        }
      } else {
        await run(
          "INSERT INTO subjects (id,student_id,semester_id,code,name,lecturer,location,color,note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          sid,
          uid,
          term,
          code,
          name,
          lecturer,
          location,
          color,
          note,
        );
      }
      for (const slot of schedule) {
        await run(
          `INSERT INTO class_slots (subject_id,weekday,starts_at,ends_at,delivery,location) VALUES (?,?,?,?,?,?)
           ON CONFLICT (subject_id,weekday,starts_at) DO UPDATE SET
           ends_at=excluded.ends_at,delivery=excluded.delivery,location=excluded.location`,
          sid,
          slot.weekday,
          slot.start,
          slot.end,
          slot.delivery,
          slot.location,
        );
      }
    });
    return await subject(uid, sid);
  }
  async function replaceChecklist(id: number, list: ChecklistItem[]) {
    await run("DELETE FROM checklist_items WHERE deadline_id = ?", id);
    for (const [index, step] of list.entries())
      await run(
        "INSERT INTO checklist_items VALUES (?, ?, ?, ?)",
        id,
        index + 1,
        step.text,
        step.done,
      );
  }
  async function saveDeadline(
    uid: number,
    input: Input,
    current: Partial<DeadlineDetail> = {},
  ) {
    const course = await subject(
      uid,
      v.string(input.subjectId ?? current.subjectId, "Môn học", 120),
    );
    const title = v.string(
      input.title ?? current.title,
      "Tiêu đề deadline",
      200,
    );
    const description = v.string(
      input.description ?? current.description ?? "",
      "Mô tả",
      4000,
      0,
    );
    const type = v.option(
      input.type ?? current.type ?? "assignment",
      "Loại deadline",
      deadlineTypes,
    );
    const due = v.dateTime(input.dueAt ?? current.dueAt);
    const priority = v.option(
      input.priority ?? current.priority ?? "medium",
      "Mức ưu tiên",
      priorities,
    );
    const hours = v.number(
      input.estimatedHours ?? current.estimatedHours ?? 1,
      "Số giờ dự kiến",
      0.25,
      500,
      false,
    );
    const defaultReminder =
      (
        await get<{
          reminder_days: 1 | 3 | 7;
        }>("SELECT reminder_days FROM students WHERE id = ?", uid)
      )?.reminder_days ?? 3;
    const reminder = v.option(
      input.reminderDays ?? current.reminderDays ?? defaultReminder,
      "Mốc nhắc việc",
      [1, 3, 7],
    );
    const resource = v.link(
      Object.hasOwn(input, "resourceUrl")
        ? input.resourceUrl
        : current.resourceUrl,
    );
    const list =
      input.checklist === undefined
        ? current.checklist
        : checklists(input.checklist);
    const manualProgress = v.number(
      input.progress ?? current.progress ?? 0,
      "Tiến độ",
      0,
      100,
    );
    const progress = list?.length
      ? Math.round(
          (100 * list.filter((step) => step.done).length) / list.length,
        )
      : manualProgress;
    const finished =
      progress === 100
        ? (current.completedAt ?? new Date().toISOString())
        : null;
    const id = await transaction(db, async () => {
      const args = [
        course.semesterId,
        course.id,
        title,
        description,
        type,
        due,
        priority,
        progress,
        hours,
        reminder,
        resource,
        finished,
      ];
      const deadlineId =
        current.id ??
        (
          await run(
            `INSERT INTO deadlines
        (student_id,semester_id,subject_id,title,description,type,due_at,priority,progress,estimated_hours,reminder_days,resource_url,completed_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            uid,
            ...args,
          )
        ).lastInsertRowid;
      if (current.id)
        await run(
          `UPDATE deadlines SET semester_id=?,subject_id=?,title=?,description=?,type=?,due_at=?,priority=?,
        progress=?,estimated_hours=?,reminder_days=?,resource_url=?,completed_at=? WHERE student_id=? AND id=?`,
          ...args,
          uid,
          deadlineId,
        );
      if (input.checklist !== undefined)
        await replaceChecklist(deadlineId, list ?? []);
      else if (progress === 100 || current.progress === 100) {
        await run(
          "UPDATE checklist_items SET done = ? WHERE deadline_id = ?",
          progress === 100,
          deadlineId,
        );
      }
      return deadlineId;
    });
    return await deadline(uid, id);
  }
  async function changeStatus(uid: number, id: unknown, input: Input) {
    const current = await deadline(uid, id);
    const selected = v.option(input.status, "Trạng thái", [
      "pending",
      "in_progress",
      "completed",
    ]);
    let progress =
      selected === "completed"
        ? 100
        : selected === "pending"
          ? 0
          : v.number(
              input.progress ?? Math.min(99, Math.max(1, current.progress)),
              "Tiến độ",
              1,
              99,
            );
    if (selected === "in_progress" && current.checklist.length) {
      progress =
        current.progress === 100
          ? 0
          : Math.round(
              (100 * current.checklist.filter((step) => step.done).length) /
                current.checklist.length,
            );
    }
    const updated = await transaction(db, async () => {
      await run(
        "UPDATE deadlines SET progress = ?, completed_at = ? WHERE student_id = ? AND id = ?",
        progress,
        progress === 100
          ? (current.completedAt ?? new Date().toISOString())
          : null,
        uid,
        current.id,
      );
      if (selected !== "in_progress")
        await run(
          "UPDATE checklist_items SET done = ? WHERE deadline_id = ?",
          selected === "completed",
          current.id,
        );
      else if (current.progress === 100)
        await run(
          "UPDATE checklist_items SET done = false WHERE deadline_id = ?",
          current.id,
        );
      return await deadline(uid, current.id);
    });
    return updated;
  }
  async function listDeadlines(uid: number, query = new URLSearchParams()) {
    const term = query.get("semesterId");
    return listDeadlinesInScope(uid, query, term ? await requireSemesterId(uid, term) : undefined);
  }
  async function listDeadlinesInScope(uid: number, query: URLSearchParams, semesterId?: number) {
    const where = ["d.student_id = ?"];
    const values: SQLValue[] = [uid];
    const add = (sql: string, value: SQLValue) => {
      where.push(sql);
      values.push(value);
    };
    if (semesterId !== undefined) add("d.semester_id = ?", semesterId);
    const course = query.get("subjectId");
    if (course) add("d.subject_id = ?", (await subject(uid, course)).id);
    for (const [key, allowed] of [
      ["type", deadlineTypes],
      ["priority", priorities],
      ["status", [...statuses, "open"]],
    ] as const) {
      const value = query.get(key);
      if (!value) continue;
      v.option(value, key, allowed);
      if (key === "status" && value === "open")
        where.push("d.status != 'completed'");
      else add(`d.${key} = ?`, value);
    }
    const day = localDay();
    const period = query.get("period");
    const from = period ? day : query.get("from");
    const to =
      period === "today"
        ? day
        : period === "next7"
          ? shiftDay(day, 6)
          : query.get("to");
    if (period) v.option(period, "Khoảng thời gian", ["today", "next7"]);
    if (from) add("d.due_at >= ?", dayStart(v.date(from)));
    if (to) add("d.due_at < ?", dayStart(shiftDay(v.date(to), 1)));
    if (from && to && from > to) v.reject("Khoảng ngày không hợp lệ.");
    const text = (query.get("search") || "").trim().toLocaleLowerCase("vi-VN");
    const now = Date.now();
    const sort = v.option(query.get("sort") || "due", "Sắp xếp", [
      "due",
      "priority",
      "progress",
      "smart",
    ]);
    const items = (
      await all<DeadlineRow>(
        `${deadlineSelect} WHERE ${where.join(" AND ")} ORDER BY d.due_at, d.id`,
        ...values,
      )
    )
      .filter((row) =>
        `${row.title} ${row.subjectName} ${row.subjectCode}`
          .toLocaleLowerCase("vi-VN")
          .includes(text),
      )
      .map((row) => enrichDeadline(row, now));
    if (sort === "priority")
      items.sort((a, b) => weights[b.priority] - weights[a.priority]);
    if (sort === "progress") items.sort((a, b) => b.progress - a.progress);
    if (sort === "smart") items.sort((a, b) => b.score - a.score);
    return items;
  }
  async function saveEvent(
    uid: number,
    input: Input,
    current: Partial<CalendarEvent> = {},
  ) {
    const course = await subject(
      uid,
      v.string(input.subjectId ?? current.subjectId, "Môn học", 120),
    );
    const title = v.string(input.title ?? current.title, "Tên sự kiện", 170);
    const kind = v.option(
      input.kind ?? current.kind,
      "Loại sự kiện",
      eventKinds,
    );
    const start = v.dateTime(input.startAt ?? current.startAt);
    const end = v.dateTime(input.endAt ?? current.endAt);
    const location = v.string(
      input.location ?? current.location ?? "",
      "Vị trí sự kiện",
      250,
      0,
    );
    if (end <= start)
      v.reject("Thời gian kết thúc phải sau thời gian bắt đầu.");
    const args = [
      course.semesterId,
      course.id,
      title,
      kind,
      start,
      end,
      location,
    ];
    if (current.id) {
      await run(
        "UPDATE calendar_events SET semester_id=?, subject_id=?, title=?, kind=?, starts_at=?, ends_at=?, location=? WHERE student_id=? AND id=?",
        ...args,
        uid,
        current.id,
      );
      return await event(uid, current.id);
    }
    const result = await run(
      "INSERT INTO calendar_events (student_id,semester_id,subject_id,title,kind,starts_at,ends_at,location) VALUES (?,?,?,?,?,?,?,?)",
      uid,
      ...args,
    );
    return await event(uid, result.lastInsertRowid);
  }
  async function calendar(uid: number, query: URLSearchParams) {
    const start = v.date(query.get("from"));
    const end = v.date(query.get("to"));
    const days = (Date.parse(end) - Date.parse(start)) / DAY + 1;
    if (days < 1 || days > 100) v.reject("Khoảng lịch phải từ 1 đến 100 ngày.");
    const term = query.get("semesterId");
    const semesterId = term ? await requireSemesterId(uid, term) : undefined;
    const args = semesterId === undefined ? [] : [semesterId];
    const events: CalendarItem[] = (
      await all<EventRow>(
        `${eventSelect} WHERE e.student_id = ? AND e.starts_at < ? AND e.ends_at > ?
      ${term ? "AND e.semester_id = ?" : ""}`,
        uid,
        dayStart(shiftDay(end, 1)),
        dayStart(start),
        ...args,
      )
    ).map((row) => ({ ...enrichEvent(row), category: "event" as const }));
    const weekly = await all<Weekly>(
      `SELECT c.*, s.name, s.color, s.version AS subject_version, h.start_date, h.end_date FROM class_slots c
      JOIN subjects s ON s.id = c.subject_id JOIN semesters h ON h.id = s.semester_id
      WHERE s.student_id = ? AND h.end_date >= ? AND h.start_date <= ? ${term ? "AND h.id = ?" : ""}`,
      uid,
      start,
      end,
      ...args,
    );
    const overrides = await listClassExceptions(db, uid);
    const key = (subjectId: string, date: string, start: string) => JSON.stringify([subjectId, date, start]);
    const byOrigin = new Map(overrides.map(row => [key(row.subjectId, row.originalDate, row.slotStart), row.change]));
    const classItem = (row: Weekly, day: string): CalendarClass => ({
      id: `class-${row.id}-${day}`,
      category: 'class',
      title: row.name,
      color: row.color,
      subjectId: row.subject_id,
      subjectVersion: row.subject_version,
      originalDate: day,
      slotStart: row.starts_at,
      start: `${day}T${row.starts_at}`,
      end: `${day}T${row.ends_at}`,
      delivery: v.option(row.delivery, 'Hình thức', ['campus', 'online', 'hybrid']),
      location: row.location,
    });
    for (let i = 0; i < days; i++) {
      const day = shiftDay(start, i);
      const weekday = new Date(day + "T00:00Z").getUTCDay() || 7;
      for (const row of weekly) {
        if (
          row.weekday !== weekday ||
          day < row.start_date ||
          day > row.end_date
        )
          continue;
        const change = byOrigin.get(key(row.subject_id, day, row.starts_at));
        if (change && change.action !== 'cancel') continue;
        const item = classItem(row, day);
        if (change) item.exception = change;
        events.push(item);
      }
    }
    for (const { subjectId, originalDate, slotStart, change } of overrides) {
      if (change.action === 'cancel' || change.date < start || change.date > end) continue;
      const originalWeekday = new Date(originalDate + 'T00:00Z').getUTCDay() || 7;
      const row = weekly.find(slot => slot.subject_id === subjectId && slot.starts_at === slotStart && slot.weekday === originalWeekday);
      if (!row) continue;
      events.push({
        ...classItem(row, originalDate),
        start: change.date + 'T' + change.start,
        end: change.date + 'T' + change.end,
        location: change.location,
        exception: change,
      });
    }
    const filter = new URLSearchParams({ from: start, to: end });
    for (const item of await listDeadlinesInScope(uid, filter, semesterId))
      events.push({ ...item, category: "deadline", start: item.due });
    return events.sort((a, b) => a.start.localeCompare(b.start));
  }
  const remove = async (
    table: "semesters" | "subjects" | "deadlines" | "calendar_events",
    row: {
      id: string | number;
    },
    uid: number,
  ) =>
    await run(
      `DELETE FROM ${table} WHERE id = ? AND student_id = ?`,
      row.id,
      uid,
    );
  const events = async (uid: number) =>
    (
      await all<EventRow>(
        `${eventSelect} WHERE e.student_id = ? ORDER BY e.starts_at, e.id`,
        uid,
      )
    ).map(enrichEvent);
  return {
    semesters,
    semester,
    saveSemester,
    deleteSemester: async (uid: number, id: unknown) =>
      await remove("semesters", await semester(uid, id), uid),
    subjects,
    subject,
    saveSubject,
    deleteSubject: async (uid: number, sid: string) =>
      await remove("subjects", await subject(uid, sid), uid),
    listDeadlines,
    deadline,
    saveDeadline,
    changeStatus,
    deleteDeadline: async (uid: number, id: unknown) =>
      await remove("deadlines", await deadline(uid, id), uid),
    async duplicate(uid: number, id: unknown) {
      const item = await deadline(uid, id);
      return await saveDeadline(uid, {
        ...item,
        title: `${item.title.slice(0, 187)} (bản sao)`,
        progress: 0,
        checklist: item.checklist.map(({ text }) => ({ text, done: false })),
      });
    },
    saveChecklist: async (uid: number, id: unknown, input: Input) =>
      await saveDeadline(
        uid,
        { checklist: v.records(input.checklist, "Checklist") },
        await deadline(uid, id),
      ),
    event,
    events,
    saveEvent,
    deleteEvent: async (uid: number, id: unknown) =>
      await remove("calendar_events", await event(uid, id), uid),
    calendar,
  };
}
