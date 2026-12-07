import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
export const students = pgTable(
  "students",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    name: text().notNull(),
    email: text().notNull(),
    email_verified: boolean().notNull().default(false),
    program: text().notNull(),
    theme: text().notNull().default("light"),
    reminder_days: integer().notNull().default(3),
    notifications_enabled: boolean().notNull().default(true),
  },
  (t) => [
    uniqueIndex("students_email_lower").on(sql`lower(${t.email})`),
    check("student_name", sql`length(trim(${t.name}))>0`),
    check("student_theme", sql`${t.theme} in ('light','dark')`),
    check("student_reminder", sql`${t.reminder_days} in (1,3,7)`),
  ],
);
export const accountTokens = pgTable('account_tokens', {
  student_id: integer().notNull().references(() => students.id, { onDelete: 'cascade' }),
  purpose: text().notNull(),
  token_hash: text().notNull().unique(),
  email: text().notNull(),
  issued_at: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
  expires_at: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
}, t => [primaryKey({ columns: [t.student_id, t.purpose] }), index('account_tokens_expiry').on(t.expires_at)]);
export const credentials = pgTable("credentials", {
  student_id: integer()
    .primaryKey()
    .references(() => students.id, { onDelete: "cascade" }),
  password_hash: text().notNull(),
});
export const sessions = pgTable(
  "sessions",
  {
    token_hash: text().primaryKey(),
    student_id: integer()
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    expires_at: timestamp({ withTimezone: true, mode: "string" }).notNull(),
    csrf_token: text().notNull(),
  },
  (t) => [
    index("sessions_by_student").on(t.student_id),
    index("sessions_by_expiry").on(t.expires_at),
  ],
);
export const googleIdentities = pgTable("google_identities", {
  subject: text().primaryKey(),
  student_id: integer().notNull().unique().references(() => students.id, { onDelete: "cascade" }),
  email: text().notNull(),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
});
export const googleChallenges = pgTable("google_challenges", {
  nonce_hash: text().primaryKey(),
  expires_at: timestamp({ withTimezone: true, mode: "string" }).notNull(),
}, t => [index("google_challenges_by_expiry").on(t.expires_at)]);
export const semesters = pgTable(
  "semesters",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    version: integer().notNull().default(1),
    student_id: integer()
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    name: text().notNull(),
    start_date: date({ mode: "string" }).notNull(),
    end_date: date({ mode: "string" }).notNull(),
    state: text().notNull(),
  },
  (t) => [
    unique("semester_owner_id").on(t.student_id, t.id),
    unique("semester_owner_name").on(t.student_id, t.name),
    uniqueIndex("one_current_semester")
      .on(t.student_id)
      .where(sql`${t.state}='current'`),
    check("semester_dates", sql`${t.end_date}>=${t.start_date}`),
    check(
      "semester_state",
      sql`${t.state} in ('current','upcoming','archived')`,
    ),
  ],
);
export const subjects = pgTable(
  "subjects",
  {
    id: text().primaryKey(),
    version: integer().notNull().default(1),
    student_id: integer().notNull(),
    semester_id: integer().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    lecturer: text().notNull(),
    location: text().notNull(),
    color: text().notNull(),
    note: text().notNull().default(""),
  },
  (t) => [
    foreignKey({
      columns: [t.student_id, t.semester_id],
      foreignColumns: [semesters.student_id, semesters.id],
    }).onDelete("cascade"),
    unique("subject_owner_scope").on(t.student_id, t.semester_id, t.id),
    unique("subject_code").on(t.semester_id, t.code),
    check("subject_color", sql`${t.color} ~ '^#[0-9a-fA-F]{6}$'`),
  ],
);
export const classSlots = pgTable(
  "class_slots",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    subject_id: text()
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    weekday: integer().notNull(),
    starts_at: time().notNull(),
    ends_at: time().notNull(),
    delivery: text().notNull(),
    location: text().notNull(),
  },
  (t) => [
    unique("slot_start").on(t.subject_id, t.weekday, t.starts_at),
    check("slot_weekday", sql`${t.weekday} between 1 and 7`),
    check("slot_times", sql`${t.ends_at}>${t.starts_at}`),
    check("slot_delivery", sql`${t.delivery} in ('campus','online','hybrid')`),
  ],
);
export const classExceptions = pgTable('class_exceptions', {
  subject_id: text().notNull(),
  weekday: integer().notNull(),
  slot_start: time().notNull(),
  original_date: date().notNull(),
  change: jsonb().$type<import('@uniplan/contracts').ClassExceptionChange>().notNull(),
}, t => [
  primaryKey({ columns: [t.subject_id, t.weekday, t.slot_start, t.original_date] }),
  foreignKey({
    columns: [t.subject_id, t.weekday, t.slot_start],
    foreignColumns: [classSlots.subject_id, classSlots.weekday, classSlots.starts_at],
  }).onDelete('cascade'),
]);
export const trashEntries = pgTable('trash_entries', {
  id: text().primaryKey(),
  student_id: integer().notNull().references(() => students.id, { onDelete: 'cascade' }),
  kind: text().notNull(),
  title: text().notNull(),
  deleted_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  graph: jsonb().notNull(),
}, t => [index('trash_entries_owner_date').on(t.student_id, t.deleted_at)]);
export const deadlineWeeklyRequests = pgTable('deadline_weekly_requests', {
  student_id: integer().notNull().references(() => students.id, { onDelete: 'cascade' }),
  request_id: text().notNull(),
  fingerprint: text().notNull(),
  count: integer().notNull(),
}, t => [primaryKey({ columns: [t.student_id, t.request_id] })]);
export const deadlines = pgTable(
  "deadlines",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    version: integer().notNull().default(1),
    student_id: integer().notNull(),
    semester_id: integer().notNull(),
    subject_id: text().notNull(),
    title: text().notNull(),
    description: text().notNull().default(""),
    type: text().notNull(),
    due_at: timestamp({ withTimezone: true, mode: "string" }).notNull(),
    priority: text().notNull(),
    progress: integer().notNull().default(0),
    estimated_hours: doublePrecision().notNull(),
    reminder_days: integer().notNull(),
    resource_url: text(),
    completed_at: timestamp({ withTimezone: true, mode: "string" }),
  },
  (t) => [
    foreignKey({
      columns: [t.student_id, t.semester_id, t.subject_id],
      foreignColumns: [subjects.student_id, subjects.semester_id, subjects.id],
    }).onDelete("cascade"),
    index("deadlines_by_student_due").on(t.student_id, t.due_at),
    index("deadlines_by_subject_due").on(t.subject_id, t.due_at),
    check("deadline_title", sql`length(trim(${t.title}))>0`),
    check(
      "deadline_type",
      sql`${t.type} in ('assignment','project','quiz','exam','presentation')`,
    ),
    check("deadline_priority", sql`${t.priority} in ('low','medium','high')`),
    check("deadline_progress", sql`${t.progress} between 0 and 100`),
    check(
      "deadline_completed",
      sql`(${t.progress}=100)=(${t.completed_at} is not null)`,
    ),
    check(
      "deadline_hours",
      sql`${t.estimated_hours}>0 and ${t.estimated_hours}<=500`,
    ),
    check("deadline_reminder", sql`${t.reminder_days} in (1,3,7)`),
  ],
);
export const checklistItems = pgTable(
  "checklist_items",
  {
    deadline_id: integer()
      .notNull()
      .references(() => deadlines.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    title: text().notNull(),
    done: boolean().notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.deadline_id, t.position] }),
    check("checklist_position", sql`${t.position}>0`),
    check("checklist_title", sql`length(trim(${t.title}))>0`),
  ],
);
export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    version: integer().notNull().default(1),
    student_id: integer().notNull(),
    semester_id: integer().notNull(),
    subject_id: text().notNull(),
    title: text().notNull(),
    kind: text().notNull(),
    starts_at: timestamp({ withTimezone: true, mode: "string" }).notNull(),
    ends_at: timestamp({ withTimezone: true, mode: "string" }).notNull(),
    location: text().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.student_id, t.semester_id, t.subject_id],
      foreignColumns: [subjects.student_id, subjects.semester_id, subjects.id],
    }).onDelete("cascade"),
    index("events_by_student_start").on(t.student_id, t.starts_at),
    check("event_times", sql`${t.ends_at}>${t.starts_at}`),
    check(
      "event_kind",
      sql`${t.kind} in ('exam','review','consultation','workshop')`,
    ),
  ],
);
export const notificationReads = pgTable(
  "notification_reads",
  {
    student_id: integer()
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    deadline_id: integer()
      .notNull()
      .references(() => deadlines.id, { onDelete: "cascade" }),
    due_at: timestamp({ withTimezone: true, mode: "string" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.student_id, t.deadline_id, t.due_at] })],
);
export const imports = pgTable(
  "imports",
  {
    student_id: integer()
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    source: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.student_id, t.source] }),
    check("import_source", sql`${t.source} in ('demo','browser')`),
  ],
);
export const snapshotPreviews = pgTable('snapshot_previews', {
  token_hash: text().primaryKey(),
  student_id: integer().notNull().references(() => students.id, { onDelete: 'cascade' }),
  snapshot_hash: text().notNull(),
  plan_hash: text().notNull(),
  expires_at: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
}, t => [index('snapshot_previews_expiry').on(t.expires_at)]);
export const snapshotImports = pgTable('snapshot_imports', {
  id: text().primaryKey(),
  student_id: integer().notNull().references(() => students.id, { onDelete: 'cascade' }),
  snapshot_hash: text().notNull(),
  exported_at: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
  imported_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  counts: jsonb().$type<import('@uniplan/contracts').SnapshotCounts>().notNull(),
}, t => [unique('snapshot_import_once').on(t.student_id, t.snapshot_hash)]);
