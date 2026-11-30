PRAGMA foreign_keys = ON;

CREATE TABLE students (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    program TEXT NOT NULL,
    theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
    reminder_days INTEGER NOT NULL DEFAULT 3 CHECK (reminder_days IN (1, 3, 7)),
    notifications_enabled INTEGER NOT NULL DEFAULT 1 CHECK (notifications_enabled IN (0, 1))
) STRICT;

CREATE TABLE semesters (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    start_date TEXT NOT NULL CHECK (date(start_date, '+0 days') IS start_date),
    end_date TEXT NOT NULL CHECK (date(end_date, '+0 days') IS end_date AND end_date >= start_date),
    state TEXT NOT NULL CHECK (state IN ('current', 'upcoming', 'archived')),
    UNIQUE (student_id, id),
    UNIQUE (student_id, name)
) STRICT;

CREATE UNIQUE INDEX one_current_semester ON semesters(student_id) WHERE state = 'current';

CREATE TABLE subjects (
    id TEXT PRIMARY KEY,
    student_id INTEGER NOT NULL,
    semester_id INTEGER NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    lecturer TEXT NOT NULL,
    location TEXT NOT NULL,
    color TEXT NOT NULL CHECK (color GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]'),
    note TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (student_id, semester_id) REFERENCES semesters(student_id, id) ON DELETE CASCADE,
    UNIQUE (student_id, semester_id, id),
    UNIQUE (semester_id, code)
) STRICT;

CREATE TABLE class_slots (
    id INTEGER PRIMARY KEY,
    subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    starts_at TEXT NOT NULL CHECK (strftime('%H:%M', starts_at) IS starts_at),
    ends_at TEXT NOT NULL CHECK (strftime('%H:%M', ends_at) IS ends_at AND ends_at > starts_at),
    delivery TEXT NOT NULL CHECK (delivery IN ('campus', 'online', 'hybrid')),
    location TEXT NOT NULL,
    UNIQUE (subject_id, weekday, starts_at)
) STRICT;

CREATE TABLE deadlines (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL,
    semester_id INTEGER NOT NULL,
    subject_id TEXT NOT NULL,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL CHECK (type IN ('assignment', 'project', 'quiz', 'exam', 'presentation')),
    due_at TEXT NOT NULL CHECK (datetime(due_at) IS NOT NULL AND substr(due_at, -1) = 'Z'),
    priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
    progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    estimated_hours REAL NOT NULL CHECK (estimated_hours > 0),
    reminder_days INTEGER NOT NULL CHECK (reminder_days IN (1, 3, 7)),
    resource_url TEXT,
    completed_at TEXT CHECK (completed_at IS NULL OR (datetime(completed_at) IS NOT NULL AND substr(completed_at, -1) = 'Z')),
    CHECK ((progress = 100) = (completed_at IS NOT NULL)),
    FOREIGN KEY (student_id, semester_id, subject_id) REFERENCES subjects(student_id, semester_id, id) ON DELETE CASCADE
) STRICT;

CREATE INDEX deadlines_by_student_due ON deadlines(student_id, due_at);
CREATE INDEX deadlines_by_subject_due ON deadlines(subject_id, due_at);

CREATE TABLE checklist_items (
    deadline_id INTEGER NOT NULL REFERENCES deadlines(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position > 0),
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
    PRIMARY KEY (deadline_id, position)
) STRICT;

CREATE TABLE calendar_events (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL,
    semester_id INTEGER NOT NULL,
    subject_id TEXT NOT NULL,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    kind TEXT NOT NULL CHECK (kind IN ('exam', 'review', 'consultation', 'workshop')),
    starts_at TEXT NOT NULL CHECK (datetime(starts_at) IS NOT NULL AND substr(starts_at, -1) = 'Z'),
    ends_at TEXT NOT NULL CHECK (datetime(ends_at) IS NOT NULL AND substr(ends_at, -1) = 'Z'
        AND julianday(ends_at) > julianday(starts_at)),
    location TEXT NOT NULL,
    FOREIGN KEY (student_id, semester_id, subject_id) REFERENCES subjects(student_id, semester_id, id) ON DELETE CASCADE
) STRICT;

CREATE INDEX calendar_events_by_student_start ON calendar_events(student_id, starts_at);

CREATE VIEW deadline_overview AS
SELECT d.*, CASE
    WHEN d.completed_at IS NOT NULL THEN 'completed'
    WHEN julianday(d.due_at) < julianday('now') THEN 'overdue'
    WHEN d.progress > 0 THEN 'in_progress'
    ELSE 'pending'
END AS status,
CASE WHEN d.completed_at IS NULL THEN NULL
    ELSE julianday(d.completed_at) <= julianday(d.due_at)
END AS on_time
FROM deadlines d;
