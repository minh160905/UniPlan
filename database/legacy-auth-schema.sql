CREATE TABLE IF NOT EXISTS credentials (
    student_id INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES credentials(student_id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS sessions_by_student ON sessions(student_id);

CREATE TABLE IF NOT EXISTS notification_reads (
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    deadline_id INTEGER NOT NULL REFERENCES deadlines(id) ON DELETE CASCADE,
    due_at TEXT NOT NULL,
    PRIMARY KEY (student_id, deadline_id, due_at)
) STRICT;

CREATE TABLE IF NOT EXISTS imports (
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK(source IN ('demo', 'browser')),
    PRIMARY KEY (student_id, source)
) STRICT;
