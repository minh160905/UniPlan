import type { Profile, Statistics, Notifications } from "@uniplan/contracts";
import type { Database } from "./storage.js";
import type { createPlanner } from "./planner.js";
type Planner = ReturnType<typeof createPlanner>;
interface IcsItem {
  id: string;
  title: string;
  start: string;
  end?: string;
  description?: string;
  location?: string;
  until?: string;
  excluded?: string[];
}
import { DAY, dayStart, localDay, shiftDay } from "./storage.js";
import * as v from "./validation.js";
import { listClassExceptions, weekday } from './class-exceptions.js';
export async function statistics(
  planner: Planner,
  uid: number,
  query: URLSearchParams,
): Promise<Statistics> {
  // Completed work belongs to its completion date; unfinished work to its due date.
  const filters = new URLSearchParams(query);
  const from = query.get("from");
  const to = query.get("to");
  if (from) v.date(from);
  if (to) v.date(to);
  if (from && to && from > to) v.reject("Khoảng ngày không hợp lệ.");
  filters.delete("from");
  filters.delete("to");
  const allItems = await planner.listDeadlines(uid, filters);
  const reportDay = (item: import("@uniplan/contracts").Deadline) =>
    item.completedAt
      ? localDay(
          Date.parse(
            item.completedAt ?? v.reject("Thiếu ngày hoàn thành.", 500),
          ),
        )
      : item.due.slice(0, 10);
  const items = allItems.filter(
    (item) =>
      (!from || reportDay(item) >= from) && (!to || reportDay(item) <= to),
  );
  const counts = { pending: 0, in_progress: 0, completed: 0, overdue: 0 };
  const bySubject = new Map<string, Statistics["subjects"][number]>();
  let onTime = 0;
  for (const item of items) {
    counts[item.status]++;
    onTime += Number(item.onTime === true);
    const course = bySubject.get(item.subjectId) || {
      id: item.subjectId,
      name: item.subjectName,
      code: item.subjectCode,
      color: item.color,
      total: 0,
      completed: 0,
    };
    course.total++;
    course.completed += Number(item.status === "completed");
    bySubject.set(item.subjectId, course);
  }
  const today = localDay();
  const nextWeek = shiftDay(today, 6);
  const open = items.filter((item) => item.status !== "completed");
  const upcoming = open
    .filter((item) => item.status !== "overdue")
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const term = query.get("semesterId");
  const completions = await planner.listDeadlines(
    uid,
    new URLSearchParams(
      term
        ? { semesterId: term, status: "completed" }
        : { status: "completed" },
    ),
  );
  const activity = new Map<string, number>();
  for (const item of completions) {
    const key = localDay(
      Date.parse(item.completedAt ?? v.reject("Thiếu ngày hoàn thành.", 500)),
    );
    activity.set(key, (activity.get(key) ?? 0) + 1);
  }
  let streak = 0;
  const last = activity.has(today) ? today : shiftDay(today, -1);
  while (activity.has(shiftDay(last, -streak))) streak++;
  const weekdayIndex = (day: string) => (new Date(day + "T00:00Z").getUTCDay() + 6) % 7;
  const monday = shiftDay(today, -weekdayIndex(today));
  // The activity grid covers the asked range, else the semester, else the last 35 days.
  const termDates = term ? await planner.semester(uid, term) : null;
  let rangeEnd = to ?? (termDates ? String(termDates.end).slice(0, 10) : today);
  let rangeStart = from ?? (termDates ? String(termDates.start).slice(0, 10) : shiftDay(today, -34));
  if (rangeEnd < rangeStart) rangeEnd = rangeStart;
  if (Math.round((Date.parse(rangeEnd + "T00:00Z") - Date.parse(rangeStart + "T00:00Z")) / DAY) > 370)
    rangeStart = shiftDay(rangeEnd, -370);
  const gridStart = shiftDay(rangeStart, -weekdayIndex(rangeStart));
  const gridDays = Math.round((Date.parse(shiftDay(rangeEnd, 6 - weekdayIndex(rangeEnd)) + "T00:00Z") - Date.parse(gridStart + "T00:00Z")) / DAY) + 1;
  let longestStreak = 0;
  for (let day = rangeStart, run = 0; day <= rangeEnd && day <= today; day = shiftDay(day, 1)) {
    run = activity.has(day) ? run + 1 : 0;
    longestStreak = Math.max(longestStreak, run);
  }
  const weeks = Array.from({ length: 6 }, (_, index) => {
    const start = shiftDay(monday, (index - 5) * 7);
    const end = shiftDay(start, 6);
    const week = items.filter(
      (item) => reportDay(item) >= start && reportDay(item) <= end,
    );
    return {
      start,
      end,
      total: week.length,
      completed: week.filter((item) => item.status === "completed").length,
    };
  });
  return {
    total: items.length,
    counts,
    onTime,
    late: counts.completed - onTime,
    dueToday: open.filter((item) => item.due.slice(0, 10) === today).length,
    dueInSevenDays: upcoming.filter((item) => item.due.slice(0, 10) <= nextWeek)
      .length,
    recommendations: [...open]
      .sort((a, b) => b.score - a.score || a.dueAt.localeCompare(b.dueAt))
      .slice(0, 3),
    upcoming: upcoming.slice(0, 5),
    subjects: [...bySubject.values()].sort((a, b) => b.total - a.total),
    streak,
    weeks,
    longestStreak,
    activityRange: { start: rangeStart, end: rangeEnd },
    activity: Array.from({ length: gridDays }, (_, index) => {
      const day = shiftDay(gridStart, index);
      return {
        day,
        count: day >= rangeStart && day <= rangeEnd ? (activity.get(day) ?? 0) : 0,
      };
    }),
  };
}
export async function reminders(
  db: Database,
  planner: Planner,
  uid: number,
): Promise<Notifications> {
  const settings = (await db.get<{
    enabled: boolean;
  }>(
    "SELECT notifications_enabled AS enabled FROM students WHERE id = ?",
    uid,
  )) ?? { enabled: false };
  if (!settings.enabled) return { unread: 0, items: [] };
  const archived = new Set(
    (await planner.semesters(uid))
      .filter((term) => term.state === "archived")
      .map((term) => term.id),
  );
  const read = new Set(
    (
      await db.all<{ id: number; dueAt: string }>(
        'SELECT deadline_id AS id,due_at AS "dueAt" FROM notification_reads WHERE student_id=?',
        uid,
      )
    ).map((row) => `${row.id}:${row.dueAt}`),
  );
  const now = Date.now();
  const rows: Notifications["items"] = (
    await planner.listDeadlines(uid, new URLSearchParams({ status: "open" }))
  )
    .filter(
      (item) =>
        !archived.has(item.semesterId) &&
        Date.parse(item.dueAt) - now <= item.reminderDays * DAY,
    )
    .map((item) => ({
      id: item.id,
      title: item.title,
      subject: item.subjectName,
      due: item.due,
      dueAt: item.dueAt,
      level:
        Date.parse(item.dueAt) < now
          ? "overdue"
          : Date.parse(item.dueAt) - now <= DAY
            ? "urgent"
            : "soon",
      read: read.has(`${item.id}:${item.dueAt}`),
    }));
  return { unread: rows.filter((item) => !item.read).length, items: rows };
}
export async function markReminders(
  db: Database,
  planner: Planner,
  uid: number,
  id?: unknown,
) {
  const rows = (await reminders(db, planner, uid)).items;
  const selected =
    id === undefined ? rows : rows.filter((item) => item.id === v.id(id));
  if (id !== undefined && selected.length === 0)
    v.reject("Không tìm thấy thông báo.", 404);
  for (const item of selected)
    await db.run(
      "INSERT INTO notification_reads VALUES (?,?,?) ON CONFLICT DO NOTHING",
      uid,
      item.id,
      item.dueAt,
    );
  return await reminders(db, planner, uid);
}
const csvCell = (cell: unknown) => {
  let value = String(cell ?? "");
  if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(value)) value = "'" + value;
  return '"' + value.replaceAll('"', '""') + '"';
};
const typeNames = {
  assignment: "Bài tập",
  project: "Đồ án",
  quiz: "Kiểm tra",
  exam: "Thi",
  presentation: "Thuyết trình",
};
const statusNames = {
  pending: "Chưa làm",
  in_progress: "Đang làm",
  completed: "Hoàn thành",
  overdue: "Quá hạn",
};
const priorityNames = { low: "Thấp", medium: "Trung bình", high: "Cao" };
const escapeIcs = (value: string) =>
  value
    .replaceAll("\\", "\\\\")
    .replace(/\r?\n|\r/g, "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
const icsDate = (value: string) =>
  value.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
function foldLine(line: string) {
  let result = "";
  let bytes = 0;
  for (const ch of line) {
    const length = Buffer.byteLength(ch);
    if (bytes + length > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += ch;
    bytes += length;
  }
  return result;
}
export async function exportData(
  db: Database,
  planner: Planner,
  uid: number,
  format: "json" | "csv" | "ics",
  profile: Profile,
) {
  const deadlines = await planner.listDeadlines(uid);
  if (format === "json") {
    const classExceptions = await listClassExceptions(db, uid);
    const details = [];
    // JSON collection may run on one transactional connection; do not queue concurrent queries on it.
    for (const item of deadlines) details.push(await planner.deadline(uid, item.id));
    return {
      type: "application/json; charset=utf-8",
      body: JSON.stringify(
        {
          version: 1,
          exportedAt: new Date().toISOString(),
          profile,
          semesters: await planner.semesters(uid),
          subjects: await planner.subjects(uid, new URLSearchParams()),
          deadlines: details,
          events: await planner.events(uid),
          ...(classExceptions.length ? { classExceptions } : {}),
        },
        null,
        2,
      ),
    };
  }
  if (format === "csv") {
    const rows = [
      [
        "Tiêu đề",
        "Môn học",
        "Loại",
        "Hạn nộp (UTC+7)",
        "Ưu tiên",
        "Trạng thái",
        "Tiến độ (%)",
      ],
      ...deadlines.map((item) => [
        item.title,
        item.subjectName,
        typeNames[item.type],
        item.due,
        priorityNames[item.priority],
        statusNames[item.status],
        item.progress,
      ]),
    ];
    return {
      type: "text/csv; charset=utf-8",
      body:
        "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
    };
  }
  const stamp = icsDate(new Date().toISOString());
  const items: IcsItem[] = [
    ...deadlines.map((item) => ({
      id: `deadline-${item.id}`,
      title: item.title,
      start: item.dueAt,
      description: item.description,
    })),
    ...(await planner.events(uid)).map((item) => ({
      id: `event-${item.id}`,
      title: item.title,
      start: item.startAt,
      end: item.endAt,
      location: item.location,
    })),
  ];
  const terms = new Map(
    (await planner.semesters(uid)).map((term) => [term.id, term]),
  );
  const overrides = await listClassExceptions(db, uid);
  for (const course of await planner.subjects(uid, new URLSearchParams())) {
    const term = terms.get(course.semesterId);
    if (!term) v.reject("Không tìm thấy học kỳ.", 500);
    const firstWeekday = weekday(term.start);
    for (const slot of course.slots) {
      const day = shiftDay(term.start, (slot.weekday - firstWeekday + 7) % 7);
      if (day > term.end) continue;
      const at = (on: string, time: string) =>
        new Date(on + "T" + time + ":00+07:00").toISOString();
      const changes = overrides.filter(row => row.subjectId === course.id &&
        row.slotStart === slot.start && weekday(row.originalDate) === slot.weekday);
      const id = `class-${course.id}-${slot.weekday}-${slot.start}`;
      items.push({
        id,
        title: course.name,
        start: at(day, slot.start),
        end: at(day, slot.end),
        location: slot.location,
        excluded: changes.map(row => at(row.originalDate, slot.start)),
        until: new Date(
          Date.parse(dayStart(shiftDay(term.end, 1))) - 1000,
        ).toISOString(),
      });
      for (const { originalDate, change } of changes) {
        if (change.action === 'cancel') continue;
        items.push({
          id: `${id}-${originalDate}`,
          title: course.name + (change.action === 'makeup' ? ' (Học bù)' : ' (Đổi lịch)'),
          start: at(change.date, change.start),
          end: at(change.date, change.end),
          location: change.location,
        });
      }
    }
  }
  const calendar = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UniPlan//Lich hoc tap//VI",
    "CALSCALE:GREGORIAN",
  ];
  for (const entry of items) {
    calendar.push(
      "BEGIN:VEVENT",
      `UID:${uid}-${entry.id}@uniplan.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsDate(entry.start)}`,
      `SUMMARY:${escapeIcs(entry.title)}`,
    );
    if (entry.end) calendar.push(`DTEND:${icsDate(entry.end)}`);
    if (entry.until)
      calendar.push(`RRULE:FREQ=WEEKLY;UNTIL=${icsDate(entry.until)}`);
    for (const excluded of entry.excluded ?? []) calendar.push(`EXDATE:${icsDate(excluded)}`);
    if (entry.description)
      calendar.push(`DESCRIPTION:${escapeIcs(entry.description)}`);
    if (entry.location) calendar.push(`LOCATION:${escapeIcs(entry.location)}`);
    calendar.push("END:VEVENT");
  }
  calendar.push("END:VCALENDAR");
  return {
    type: "text/calendar; charset=utf-8",
    body: calendar.map(foldLine).join("\r\n") + "\r\n",
  };
}
