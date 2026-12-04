import assert from 'node:assert/strict';
import { test } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { testDatabase } from './database.mjs';
import { openDatabase, migrateDatabase } from './runtime.mjs';

test('Google migration upgrades the previous schema without removing local credentials or active sessions', async () => {
  const target = await testDatabase(); const db = openDatabase(target.url);
  const directory = await mkdtemp(join(tmpdir(), 'uniplan-google-migration-'));
  try {
    await mkdir(join(directory, 'meta'));
    const journal = JSON.parse(await readFile(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'));
    const first = journal.entries[0];
    await writeFile(join(directory, first.tag + '.sql'), await readFile(new URL('../drizzle/' + first.tag + '.sql', import.meta.url)));
    await writeFile(join(directory, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: [first] }));
    await migrate(db.orm, { migrationsFolder: directory });
    await db.run("INSERT INTO students(id,name,email,program) VALUES(1,'Before Google','before@example.test','')");
    await db.run("INSERT INTO credentials VALUES(1,'existing-hash')");
    await db.run('INSERT INTO sessions VALUES(?,?,?,?)', 'a'.repeat(64), 1, '2027-12-31T00:00:00Z', 'b'.repeat(64));
    await migrateDatabase(db);
    assert.equal((await db.get('SELECT password_hash FROM credentials WHERE student_id=1')).password_hash, 'existing-hash');
    assert.equal((await db.get('SELECT count(*) AS count FROM sessions')).count, 1);
    await db.run("INSERT INTO students(id,name,email,program) VALUES(2,'Google only','only@example.test','')");
    await db.run('INSERT INTO google_identities(subject,student_id,email) VALUES(?,?,?)', 'google-only-sub', 2, 'only@example.test');
    await db.run('INSERT INTO sessions VALUES(?,?,?,?)', 'c'.repeat(64), 2, '2027-12-31T00:00:00Z', 'd'.repeat(64));
    assert.equal((await db.get('SELECT count(*) AS count FROM credentials WHERE student_id=2')).count, 0);
    assert.equal((await db.get('SELECT count(*) AS count FROM sessions')).count, 2);
    await migrateDatabase(db); // Running migrate again is safe.
    assert.equal((await db.get('SELECT count(*) AS count FROM sessions')).count, 2);
  } finally {
    await db.close(); await target.dispose(); await rm(directory, { recursive: true, force: true });
  }
});
