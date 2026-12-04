import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { request } from '@playwright/test';

// Run from the repository root. Never target the developer's PostgreSQL instance.
process.loadEnvFile('.env.docker.local');
const mode = process.argv[2] ?? 'verify';
assert.ok(['verify', 'backup', 'tls'].includes(mode));
const composeFiles = mode === 'tls' ? ['-f', 'compose.yaml', '-f', 'compose.https.yaml'] : [];
function compose(...args) {
  return execFileSync('docker', ['compose', '--env-file', '.env.docker.local', ...composeFiles, ...args], {
    encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  }).trim();
}
function sql(database, statement) {
  return compose('exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'uniplan_admin', '-d', database, '-Atc', statement);
}
function fingerprint(database) {
  const relations = sql(database, `SELECT quote_ident(n.nspname)||'.'||quote_ident(c.relname)
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','drizzle') AND c.relkind IN ('r','v') ORDER BY 1`).split('\n');
  return relations.map(table => ({ table, fingerprint: sql(database,
    `SELECT count(*)||':'||md5(coalesce(string_agg(row_to_json(t)::text,E'\\n' ORDER BY row_to_json(t)::text),'')) FROM ${table} t`) }));
}
function backupAndRestore() {
  mkdirSync('data/backups', { recursive: true });
  const suffix = randomUUID().replaceAll('-', '');
  const temporary = 'uniplan_restore_' + suffix;
  assert.match(temporary, /^uniplan_restore_[a-f0-9]{32}$/);
  const containerFile = '/tmp/uniplan-' + suffix + '.dump';
  const backup = resolve('data/backups/uniplan-' + new Date().toISOString().replaceAll(':', '-') + '.dump');
  const before = fingerprint('uniplan');
  try {
    compose('exec', '-T', 'db', 'pg_dump', '-U', 'uniplan_admin', '-d', 'uniplan', '-Fc', '-f', containerFile);
    compose('cp', 'db:' + containerFile, backup);
    assert.ok(statSync(backup).size > 0);
    sql('postgres', `CREATE DATABASE ${temporary} OWNER uniplan_app`);
    compose('exec', '-T', 'db', 'pg_restore', '--exit-on-error', '--no-owner', '--no-acl', '--role=uniplan_app', '-U', 'uniplan_admin', '-d', temporary, containerFile);
    const after = fingerprint(temporary);
    assert.deepEqual(after, before, 'Restored rows/views/migration journal must match');
    assert.equal(sql(temporary, `SELECT count(*) FROM pg_sequences WHERE schemaname='public' AND sequenceowner<>'uniplan_app'`), '0');
    writeFileSync('data/docker-restore-report.json', JSON.stringify({ at: new Date().toISOString(), verified: true, backup, relations: before }, null, 2));
    console.log(`Backup restored and verified: ${before.length} tables/views; ${backup}`);
  } finally {
    sql('postgres', `DROP DATABASE IF EXISTS ${temporary} WITH (FORCE)`);
    compose('exec', '-T', 'db', 'rm', '-f', containerFile);
  }
}

if (mode === 'backup') {
  backupAndRestore();
} else {
  const tls = mode === 'tls';
  const origin = tls ? `https://localhost:${process.env.HTTPS_PORT ?? 8443}` : `http://127.0.0.1:${process.env.HTTP_PORT ?? 8080}`;
  const client = await request.newContext({ baseURL: origin, ignoreHTTPSErrors: tls }); // Local Caddy CA only.
  async function api(path, data, method = 'GET') {
    const headers = { Origin: origin };
    if (method !== 'GET' && !['/auth/register', '/auth/login'].includes(path)) {
      const csrf = await client.get('/api/auth/csrf');
      assert.equal(csrf.status(), 200);
      headers['X-CSRF-Token'] = (await csrf.json()).token;
    }
    const response = await client.fetch('/api' + path, { method, data, headers });
    assert.ok(response.ok(), `${method} ${path}: HTTP ${response.status()}`);
    return response;
  }
  try {
    assert.equal((await client.get('/api/ready')).status(), 200);
    assert.equal((await client.get('/subjects')).status(), 200);
    assert.equal((await client.get('/api/not-a-route')).status(), 404);
    assert.equal((await client.get('/assets/not-a-file.js')).status(), 404);
    const account = { name: 'Docker smoke', email: `docker-${randomUUID()}@example.test`, password: randomUUID() + '!Aa1' };
    const login = await api('/auth/register', account, 'POST');
    const cookie = login.headers()['set-cookie'];
    assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Lax/i);
    if (tls) assert.match(cookie, /; Secure/i);
    const invalid = await client.post('/api/semesters', { headers: { Origin: origin }, data: {} });
    assert.equal(invalid.status(), 403, 'Missing CSRF must be rejected through Caddy');
    const term = await (await api('/semesters', { name: 'Docker verification', start: '2026-01-01', end: '2027-12-31', state: 'current' }, 'POST')).json();
    const subject = await (await api('/subjects', { semesterId: term.id, name: 'Docker subject', code: 'DOCKER' }, 'POST')).json();
    const deadline = await (await api('/deadlines', { subjectId: subject.id, title: 'Persistent Docker deadline', dueAt: '2027-01-01T23:59', checklist: [{ text: 'Verified', done: true }, { text: 'Pending', done: false }] }, 'POST')).json();
    assert.equal(deadline.progress, 50);
    const snapshot = await (await api('/exports/json')).json();
    const preview = await (await api('/imports/snapshot/preview', { snapshot }, 'POST')).json();
    assert.equal(preview.counts.deadlines, 1);
    assert.equal((await (await api('/semesters')).json()).length, 1, 'Preview must not import data');
    assert.equal((await api('/imports/snapshot', { snapshot, previewToken: preview.previewToken }, 'POST')).status(), 201);
    const termsAfterRestore = await (await api('/semesters')).json();
    assert.equal(termsAfterRestore.length, 2);
    assert.ok(termsAfterRestore.some(item => item.id === term.id && item.state === 'current' && item.version === term.version));
    assert.equal((await (await api('/imports/snapshots')).json()).length, 1);
    const csrf = await (await client.get('/api/auth/csrf')).json();
    const duplicate = await client.post('/api/imports/snapshot/preview', {
      headers: { Origin: origin, 'X-CSRF-Token': csrf.token }, data: { snapshot },
    });
    assert.equal(duplicate.status(), 409);
    assert.equal((await duplicate.json()).code, 'SNAPSHOT_ALREADY_IMPORTED');
    console.log('JSON export, preview, additive restore and duplicate protection passed through Caddy.');
    if (!tls) {
      assert.equal(sql('postgres', `SELECT rolsuper||':'||rolcreatedb||':'||rolcreaterole FROM pg_roles WHERE rolname='uniplan_app'`), 'false:false:false');
      compose('restart', 'db', 'api');
      let ready = false;
      for (let i = 0; i < 60; i++) {
        try { ready = (await client.get('/api/ready', { timeout: 1000 })).ok(); } catch {}
        if (ready) break;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      assert.ok(ready, 'Stack ready after restart');
      const saved = await (await api('/deadlines')).json();
      assert.ok(saved.some(item => item.id === deadline.id && item.progress === 50));
      console.log('Restart preserved the session, deadline and checklist. App role has no administrative privileges.');
      backupAndRestore();
    }
    await api('/auth/logout', {}, 'POST');
    assert.equal((await client.get('/api/users/me')).status(), 401);
    await api('/auth/login', account, 'POST');
    console.log(`${tls ? 'HTTPS/Secure cookie' : 'HTTP'}: auth, CSRF, SPA, missing assets/API, writes and logout/login passed.`);
  } finally { await client.dispose(); }
}
