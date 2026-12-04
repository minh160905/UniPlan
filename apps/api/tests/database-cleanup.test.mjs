import assert from 'node:assert/strict';
import { test } from 'vitest';
import pg from 'pg';
import { testDatabase } from './database.mjs';

test('temporary database cleanup waits for a live client to close instead of forcibly terminating it', async () => {
  const target = await testDatabase();
  const client = new pg.Client({ connectionString:target.url });
  let cleanup;
  try {
    await client.connect();
    const pending = client.query('SELECT pg_sleep(0.2), 42 AS value');
    cleanup = target.dispose();
    // A client still in use must remain usable until its owner closes it.
    assert.equal((await pending).rows[0].value,42);
  } finally { await client.end(); await (cleanup ?? target.dispose()); }
  await target.dispose(); // Repeated teardown does not issue a second DROP/end.
  const admin = new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  try { assert.equal((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[new URL(target.url).pathname.slice(1)])).rowCount,0); }
  finally { await admin.end(); }
});

test('repeated short-lived pools clean up their generated databases and leave neighboring databases intact', async () => {
  const neighbor = await testDatabase(), probe = new pg.Pool({connectionString:neighbor.url});
  try {
    for(let i=0;i<8;i++) {
      const target = await testDatabase(), pool = new pg.Pool({connectionString:target.url,max:3});
      try { await Promise.all(Array.from({length:3},()=>pool.query('SELECT 1'))); }
      finally { await pool.end(); await target.dispose(); }
      assert.equal((await probe.query('SELECT 1 FROM pg_database WHERE datname=$1',[new URL(target.url).pathname.slice(1)])).rowCount,0);
      assert.equal((await probe.query('SELECT 1 AS alive')).rows[0].alive,1);
    }
  } finally { await probe.end(); await neighbor.dispose(); }
});
