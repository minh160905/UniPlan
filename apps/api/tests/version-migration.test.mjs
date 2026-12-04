import assert from 'node:assert/strict';
import { test } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { testDatabase } from './database.mjs';
import { openDatabase, migrateDatabase, createPlanner } from './runtime.mjs';

test('version migration preserves existing planning data and sessions, extends the view and enforces increments in the DB', async () => {
  const target = await testDatabase(); const db = openDatabase(target.url);
  const directory = await mkdtemp(join(tmpdir(), 'uniplan-version-migration-'));
  try {
    await mkdir(join(directory, 'meta'));
    const journal = JSON.parse(await readFile(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'));
    for (const entry of journal.entries.slice(0, 2))
      await writeFile(join(directory, entry.tag + '.sql'), await readFile(new URL('../drizzle/' + entry.tag + '.sql', import.meta.url)));
    await writeFile(join(directory, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: journal.entries.slice(0, 2) }));
    await migrate(db.orm, { migrationsFolder: directory });
    await db.run("INSERT INTO students(id,name,email,program) VALUES(1,'Existing','existing@example.test','')");
    await db.run("INSERT INTO credentials VALUES(1,'existing-hash')");
    await db.run("INSERT INTO google_identities(subject,student_id,email) VALUES('existing-sub',1,'existing@example.test')");
    await db.run('INSERT INTO sessions VALUES(?,?,?,?)', 'a'.repeat(64), 1, '2027-12-31T00:00:00Z', 'b'.repeat(64));
    await db.run("INSERT INTO semesters(id,student_id,name,start_date,end_date,state) VALUES(1,1,'Existing term','2026-01-01','2027-12-31','current')");
    await db.run("INSERT INTO subjects VALUES('old',1,1,'OLD','Existing subject','','','#6366f1','')");
    await db.run("INSERT INTO deadlines(id,student_id,semester_id,subject_id,title,description,type,due_at,priority,progress,estimated_hours,reminder_days) VALUES(1,1,1,'old','Existing task','','project','2027-01-01T16:59:00Z','high',50,2,3)");
    await db.run("INSERT INTO checklist_items VALUES(1,1,'Done',true),(1,2,'Pending',false)");
    await db.run("INSERT INTO calendar_events(id,student_id,semester_id,subject_id,title,kind,starts_at,ends_at,location) VALUES(1,1,1,'old','Existing event','review','2027-01-01T02:00:00Z','2027-01-01T03:00:00Z','A101')");
    await migrateDatabase(db);
    const planner = createPlanner(db);
    for (const record of [await planner.semester(1, 1), await planner.subject(1, 'old'), await planner.deadline(1, 1), await planner.event(1, 1)]) assert.equal(record.version, 1);
    const task = await planner.deadline(1, 1);
    assert.equal(task.progress, 50); assert.equal(task.completedAt, null); assert.equal(task.checklist.length, 2);
    assert.equal((await db.get('SELECT count(*) AS count FROM sessions')).count, 1);
    assert.equal((await db.get('SELECT count(*) AS count FROM google_identities')).count, 1);
    await db.run("UPDATE deadlines SET title='Changed', version=999 WHERE id=1");
    assert.equal((await planner.deadline(1, 1)).version, 2);
    await migrateDatabase(db);
    assert.equal((await planner.deadline(1, 1)).version, 2);
  } finally { await db.close(); await target.dispose(); await rm(directory, { recursive: true, force: true }); }
});
