import type { DatabaseSync as SQLiteDatabase } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  DAY,
  localDay,
  localTime,
  transaction,
  type Database,
} from "./storage.js";
import type { createPlanner } from "./planner.js";
import type * as schema from "./db/schema.js";
import * as v from "./validation.js";
type Planner = ReturnType<typeof createPlanner>;
const types: Record<string, string> = {
  "Bài tập": "assignment",
  Project: "project",
  "Kiểm tra": "quiz",
  Thi: "exam",
  "Thuyết trình": "presentation",
};
const priorities: Record<string, string> = {
  Thấp: "low",
  "Trung bình": "medium",
  Cao: "high",
};
const mapped = <K, V>(map: Map<K, V>, key: K): V =>
  map.get(key) ?? v.reject("Nguồn dữ liệu thiếu quan hệ.", 400);
function rows<T extends object>(
  db: SQLiteDatabase,
  table: string,
  uid = 1,
): T[] {
  return db
    .prepare(`SELECT * FROM ${table} WHERE student_id=?`)
    .all(uid) as unknown as T[];
}
export async function importDemo(db: Database, uid: number, seedPath: string) {
  const { DatabaseSync } = await import("node:sqlite");
  const seed = new DatabaseSync(seedPath, { readOnly: true });
  try {
    return await transaction(db, async () => {
      if (
        await db.get(
          "SELECT 1 FROM imports WHERE student_id=? AND source='demo'",
          uid,
        )
      )
        v.reject("Tài khoản này đã nạp bộ dữ liệu mẫu.", 409);
      await db.run("INSERT INTO imports VALUES (?,'demo')", uid);
      const semesters = rows<typeof schema.semesters.$inferSelect>(
        seed,
        "semesters",
      );
      const current = semesters.find((x) => x.state === "current");
      if (!current) v.reject("Thiếu học kỳ mẫu.");
      const offset =
        Date.parse(localDay() + "T00:00Z") -
        (Date.parse(current.start_date + "T00:00Z") + 74 * DAY);
      const shift = (value: string) =>
        new Date(Date.parse(value) + offset).toISOString();
      const terms = new Map<number, number>();
      const subjects = new Map<string, string>();
      const hasActive = await db.get(
        "SELECT 1 FROM semesters WHERE student_id=? AND state='current'",
        uid,
      );
      for (const row of semesters) {
        let name = "Mẫu · " + row.name;
        let serial = 1;
        while (
          await db.get(
            "SELECT 1 FROM semesters WHERE student_id=? AND name=?",
            uid,
            name,
          )
        )
          name = `Mẫu · ${row.name} (${++serial})`;
        const result = await db.run(
          "INSERT INTO semesters (student_id,name,start_date,end_date,state) VALUES (?,?,?,?,?)",
          uid,
          name,
          shift(row.start_date).slice(0, 10),
          shift(row.end_date).slice(0, 10),
          hasActive && row.state === "current" ? "upcoming" : row.state,
        );
        terms.set(row.id, result.lastInsertRowid);
      }
      for (const row of rows<typeof schema.subjects.$inferSelect>(
        seed,
        "subjects",
      )) {
        const sid = randomUUID();
        subjects.set(row.id, sid);
        await db.run(
          "INSERT INTO subjects (id,student_id,semester_id,code,name,lecturer,location,color,note) VALUES (?,?,?,?,?,?,?,?,?)",
          sid,
          uid,
          mapped(terms, row.semester_id),
          row.code,
          row.name,
          row.lecturer,
          row.location,
          row.color,
          row.note,
        );
        const slots = seed
          .prepare("SELECT * FROM class_slots WHERE subject_id=?")
          .all(row.id) as unknown as (typeof schema.classSlots.$inferSelect)[];
        for (const slot of slots)
          await db.run(
            "INSERT INTO class_slots (subject_id,weekday,starts_at,ends_at,delivery,location) VALUES (?,?,?,?,?,?)",
            sid,
            slot.weekday,
            slot.starts_at,
            slot.ends_at,
            slot.delivery,
            slot.location,
          );
      }
      const tasks = rows<typeof schema.deadlines.$inferSelect>(
        seed,
        "deadlines",
      );
      for (const row of tasks) {
        const result = await db.run(
          "INSERT INTO deadlines (student_id,semester_id,subject_id,title,description,type,due_at,priority,progress,estimated_hours,reminder_days,resource_url,completed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
          uid,
          mapped(terms, row.semester_id),
          mapped(subjects, row.subject_id),
          row.title,
          row.description,
          row.type,
          shift(row.due_at),
          row.priority,
          row.progress,
          row.estimated_hours,
          row.reminder_days,
          row.resource_url,
          row.completed_at ? shift(row.completed_at) : null,
        );
        const steps = seed
          .prepare("SELECT * FROM checklist_items WHERE deadline_id=?")
          .all(
            row.id,
          ) as unknown as (typeof schema.checklistItems.$inferSelect)[];
        for (const step of steps)
          await db.run(
            "INSERT INTO checklist_items VALUES (?,?,?,?)",
            result.lastInsertRowid,
            step.position,
            step.title,
            Boolean(step.done),
          );
      }
      const events = rows<typeof schema.calendarEvents.$inferSelect>(
        seed,
        "calendar_events",
      );
      for (const row of events)
        await db.run(
          "INSERT INTO calendar_events (student_id,semester_id,subject_id,title,kind,starts_at,ends_at,location) VALUES (?,?,?,?,?,?,?,?)",
          uid,
          mapped(terms, row.semester_id),
          mapped(subjects, row.subject_id),
          row.title,
          row.kind,
          shift(row.starts_at),
          shift(row.ends_at),
          row.location,
        );
      return {
        semesters: terms.size,
        subjects: subjects.size,
        deadlines: tasks.length,
        events: events.length,
      };
    });
  } finally {
    seed.close();
  }
}
export async function importBrowser(
  db: Database,
  planner: Planner,
  uid: number,
  input: Record<string, unknown>,
) {
  const tasks = v.records(input.deadlines, "Deadline cũ", 1000).map((value, index) => {
    const row = v.object(value);
    const due = v.dateTime(row.due);
    const checklist = v.records(row.checklist ?? [], 'Checklist').map(value => {
      const step = v.object(value);
      return { text: v.string(step.text, 'Bước checklist', 180), done: v.boolean(step.done, 'Trạng thái checklist') };
    });
    const calculated = checklist.length ? Math.round(100 * checklist.filter(step => step.done).length / checklist.length) : 0;
    const progress = v.number(row.progress ?? calculated, 'Tiến độ', 0, 100);
    const fail = (field: string, message: string): never => {
      const text = `Deadline số ${index + 1}: ${message}`;
      throw new v.ApiError(400, text, 'LEGACY_IMPORT_INVALID', { [`deadlines.${index}.${field}`]: [message] });
    };
    if (checklist.length && progress !== calculated)
      fail('progress', `tiến độ ${progress}% không khớp checklist (${calculated}%). Vui lòng sửa tệp trước khi nhập.`);
    const completedAt = row.completedAt == null || row.completedAt === '' ? null : v.dateTime(row.completedAt);
    if (progress === 100 && !completedAt)
      fail('completedAt', 'deadline hoàn thành cần ngày hoàn thành gốc để giữ đúng lịch sử.');
    if (progress !== 100 && completedAt)
      fail('completedAt', 'deadline chưa hoàn thành không được có ngày hoàn thành.');
    return Object.assign({}, row, { due, progress, checklist, completedAt });
  });
  const courses = v.records(input.subjects, "Môn học cũ", 50).map(v.object);
  if (!tasks.length) v.reject("Không tìm thấy deadline trong bản cũ.");
  const dates = tasks
    .map((row) => localTime(v.dateTime(row.due)).slice(0, 10))
    .sort();
  return transaction(db, async () => {
    if (
      await db.get(
        "SELECT 1 FROM imports WHERE student_id=? AND source='browser'",
        uid,
      )
    )
      v.reject("Tài khoản đã nhập dữ liệu trình duyệt.", 409);
    await db.run("INSERT INTO imports VALUES (?,'browser')", uid);
    const existing = await planner.semesters(uid);
    const taken = new Set(existing.map((x) => x.name));
    let name = "Dữ liệu từ trình duyệt";
    let serial = 1;
    while (taken.has(name)) name = `Dữ liệu từ trình duyệt (${++serial})`;
    const term = await planner.saveSemester(uid, {
      name,
      start: dates[0],
      end: dates.at(-1),
      state: existing.some((x) => x.state === "current")
        ? "archived"
        : "current",
    });
    const keys = new Map<unknown, string>();
    for (const row of courses) {
      const course = await planner.saveSubject(uid, {
        ...row,
        semesterId: term.id,
        location: row.room,
      });
      keys.set(row.id, course.id);
    }
    for (const row of tasks) {
      const sid = keys.get(row.subject);
      if (!sid) v.reject("Có deadline tham chiếu đến môn học không tồn tại.");
      const item = await planner.saveDeadline(uid, {
        subjectId: sid,
        title: row.title,
        description: row.description,
        type: typeof row.type === "string" ? types[row.type] : undefined,
        dueAt: row.due,
        priority:
          typeof row.priority === "string"
            ? priorities[row.priority]
            : undefined,
        progress: row.progress,
        estimatedHours: row.hours,
        reminderDays: row.reminder,
        resourceUrl: row.resourceUrl,
        checklist: row.checklist,
      });
      if (item.progress === 100 && row.completedAt)
        await db.run(
          "UPDATE deadlines SET completed_at=? WHERE id=?",
          v.dateTime(row.completedAt),
          item.id,
        );
    }
    return { semesterId: term.id, deadlines: tasks.length };
  });
}
