import assert from 'node:assert/strict';
import { test } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { testDatabase } from './database.mjs';
import { openDatabase, migrateDatabase, createPlanner } from './runtime.mjs';
const runtime = process.env.UNIPLAN_TEST_BUILD === '1' ? ['../dist/', 'js'] : ['../src/', 'ts'];
const { previewSnapshot, restoreSnapshot } = await import(runtime[0] + 'snapshot-import.' + runtime[1]);

test('snapshot migration upgrades existing Google/version data without resetting sessions or revisions and remains idempotent', async () => {
  const target = await testDatabase(), db = openDatabase(target.url);
  const directory = await mkdtemp(join(tmpdir(), 'uniplan-snapshot-migration-'));
  try {
    await mkdir(join(directory, 'meta'));
    const journal = JSON.parse(await readFile(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'));
    const previous = journal.entries.slice(0, 3);
    for (const entry of previous) await writeFile(join(directory, entry.tag + '.sql'), await readFile(new URL('../drizzle/' + entry.tag + '.sql', import.meta.url)));
    await writeFile(join(directory, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: previous }));
    await migrate(db.orm, { migrationsFolder: directory });
    await db.run("INSERT INTO students(id,name,email,program) VALUES(1,'Existing','existing@example.test','')");
    await db.run("INSERT INTO credentials VALUES(1,'original-hash')");
    await db.run("INSERT INTO google_identities(subject,student_id,email) VALUES('original-google',1,'existing@example.test')");
    await db.run('INSERT INTO sessions VALUES(?,?,?,?)', 'a'.repeat(64), 1, '2027-12-31T00:00:00Z', 'b'.repeat(64));
    const planner = createPlanner(db);
    const original = await planner.saveSemester(1, { name: 'Kept term', start: '2026-01-01', end: '2027-12-31', state: 'current' });
    await migrateDatabase(db);
    assert.deepEqual(await planner.semester(1, original.id), original);
    assert.equal((await db.get('SELECT password_hash FROM credentials WHERE student_id=1')).password_hash, 'original-hash');
    assert.equal((await db.get('SELECT count(*) AS count FROM sessions')).count, 1);
    assert.equal((await db.get('SELECT count(*) AS count FROM google_identities')).count, 1);
    const snapshot = { version: 1, exportedAt: '2026-12-04T00:00:00Z', semesters: [original], subjects: [], deadlines: [], events: [] };
    const preview = await previewSnapshot(db, planner, 1, snapshot);
    await restoreSnapshot(db, planner, 1, snapshot, preview.previewToken);
    await migrateDatabase(db);
    assert.deepEqual(await planner.semester(1, original.id), original);
    assert.equal((await db.get('SELECT count(*) AS count FROM snapshot_imports')).count, 1);
  } finally { await db.close(); await target.dispose(); await rm(directory, { recursive: true, force: true }); }
});
