import assert from "node:assert/strict";
import { test } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { testDatabase } from "./database.mjs";
import { openDatabase, migrateDatabase } from "./runtime.mjs";
import { start } from "./http.mjs";
const built = process.env.UNIPLAN_TEST_BUILD === "1";
const { transferSqlite, TransferError } = await import(
  (built ? "../dist/" : "../src/") + "sqlite-transfer." + (built ? "js" : "ts")
);
const { hashPassword } = await import(
  (built ? "../dist/" : "../src/") + "auth." + (built ? "js" : "ts")
);
async function fixture(t) {
  const target = await testDatabase();
  const db = openDatabase(target.url);
  const dir = await mkdtemp(join(tmpdir(), "uniplan-transfer-"));
  const path = join(dir, "source.sqlite");
  t.onTestFinished(async () => {
    await db.close();
    await target.dispose();
    await rm(dir, { recursive: true, force: true });
  });
  await migrateDatabase(db);
  const source = new DatabaseSync(path);
  source.exec(
    await readFile(
      new URL("../../../database/schema.sql", import.meta.url),
      "utf8",
    ),
  );
  source.exec(
    await readFile(
      new URL("../../../database/legacy-auth-schema.sql", import.meta.url),
      "utf8",
    ),
  );
  const encoded = await hashPassword("migration-password-example");
  source
    .prepare("INSERT INTO students (id,name,email,program) VALUES (1,?,?,?)")
    .run("Legacy", "legacy@example.test", "Test");
  source.prepare("INSERT INTO credentials VALUES (1,?)").run(encoded);
  source
    .prepare("INSERT INTO semesters VALUES (1,1,?,?,?,?)")
    .run("Legacy term", "2026-01-01", "2027-01-01", "current");
  source
    .prepare("INSERT INTO subjects VALUES (?,?,?,?,?,?,?,?,?)")
    .run(
      "legacy-subject",
      1,
      1,
      "WEB",
      "Legacy subject",
      "Lecturer",
      "A101",
      "#6366f1",
      "Note",
    );
  source
    .prepare("INSERT INTO class_slots VALUES (1,?,?,?,?,?,?)")
    .run("legacy-subject", 1, "07:30", "09:30", "campus", "A101");
  source
    .prepare("INSERT INTO deadlines VALUES (1,1,1,?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "legacy-subject",
      "Legacy task",
      "Description",
      "project",
      "2026-12-01T16:59:00.000Z",
      "high",
      50,
      2.5,
      3,
      null,
      null,
    );
  source
    .prepare("INSERT INTO checklist_items VALUES (1,1,?,1),(1,2,?,0)")
    .run("Done", "Pending");
  source
    .prepare("INSERT INTO calendar_events VALUES (1,1,1,?,?,?,?,?,?)")
    .run(
      "legacy-subject",
      "Review",
      "review",
      "2026-12-01T02:00:00.000Z",
      "2026-12-01T03:00:00.000Z",
      "A102",
    );
  source
    .prepare("INSERT INTO notification_reads VALUES (1,1,?)")
    .run("2026-12-01T16:59:00.000Z");
  source.prepare("INSERT INTO imports VALUES (1,'demo')").run();
  source
    .prepare("INSERT INTO sessions VALUES (?,1,?)")
    .run("a".repeat(64), Date.now() + 100000);
  source.close();
  return { target, db, path, encoded };
}
test("SQLite dry-run rolls back, transfer verifies all values, preserves credentials and resets sequences", async (t) => {
  const { target, db, path, encoded } = await fixture(t);
  const before = await readFile(path);
  const unsafe = spawnSync(process.execPath, [
    '--import', 'tsx', fileURLToPath(new URL('../scripts/transfer.ts', import.meta.url)),
    '--source', path, '--report', path,
  ], { env: { ...process.env, DATABASE_URL: target.url }, encoding: 'utf8' });
  assert.equal(unsafe.status, 1);
  assert.match(unsafe.stderr, /must not overwrite/);
  assert.deepEqual(await readFile(path), before);
  const dry = await transferSqlite(db, path, true);
  assert.equal(dry.verified, true);
  assert.equal(dry.tables.length, 10);
  assert.equal(dry.skippedSessions, 1);
  assert.equal(dry.checklistMismatches.length, 0);
  assert.equal(
    (await db.get("SELECT count(*) AS count FROM students")).count,
    0,
  );
  const report = await transferSqlite(db, path);
  assert.equal(report.verified, true);
  assert.deepEqual(report.tables, dry.tables);
  assert.equal(
    (await db.get("SELECT count(*) AS count FROM sessions")).count,
    0,
  );
  assert.equal(
    (await db.get("SELECT password_hash FROM credentials WHERE student_id=1"))
      .password_hash,
    encoded,
  );
  assert.equal(
    (await db.get("SELECT due_at FROM deadlines WHERE id=1")).due_at,
    "2026-12-01T16:59:00.000Z",
  );
  assert.equal(
    (await db.get("SELECT starts_at FROM class_slots WHERE id=1")).starts_at,
    "07:30",
  );
  await assert.rejects(transferSqlite(db, path), TransferError);
  assert.equal(
    (await db.get("SELECT count(*) AS count FROM students")).count,
    1,
  );
  const app = await start(target.url);
  try {
    const a = app.client();
    assert.equal(
      (
        await a("/auth/login", "POST", {
          email: "legacy@example.test",
          password: "migration-password-example",
        })
      ).status,
      200,
    );
    const created = await a("/semesters", "POST", {
      name: "Next",
      start: "2027-01-02",
      end: "2027-06-01",
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.id, 2);
  } finally {
    await app.close();
  }
});
test("invalid references roll back transfer and legacy checklist differences are reported without rewriting history", async (t) => {
  const { db, path } = await fixture(t);
  let source = new DatabaseSync(path);
  source.exec("PRAGMA foreign_keys=OFF");
  source.prepare("UPDATE deadlines SET subject_id='missing' WHERE id=1").run();
  source.close();
  await assert.rejects(transferSqlite(db, path));
  assert.equal(
    (await db.get("SELECT count(*) AS count FROM students")).count,
    0,
  );
  source = new DatabaseSync(path);
  source
    .prepare(
      "UPDATE deadlines SET subject_id='legacy-subject',progress=30 WHERE id=1",
    )
    .run();
  source.close();
  const report = await transferSqlite(db, path);
  assert.deepEqual(report.checklistMismatches, [
    { id: 1, stored: 30, calculated: 50 },
  ]);
  assert.equal(
    (await db.get("SELECT progress FROM deadlines WHERE id=1")).progress,
    30,
  );
});
