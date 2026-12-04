import { once } from 'node:events';
import { createApp } from '../../apps/api/dist/app.js';
import { openDatabase, migrateDatabase } from '../../apps/api/dist/storage.js';
import { testDatabase } from '../../apps/api/tests/database.mjs';

// Each worker receives its own migrated PostgreSQL database, never the demo DB.
export async function reviewServer(options = {}) {
  const target = await testDatabase();
  const database = openDatabase(target.url);
  let server;
  try {
    await migrateDatabase(database);
    server = createApp({ database, ...options });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return {
      origin: 'http://127.0.0.1:' + server.address().port,
      database,
      async close() {
        try { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
        finally { await database.close(); await target.dispose(); }
      },
    };
  } catch (error) {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await database.close();
    await target.dispose();
    throw error;
  }
}

export async function write(request, origin, path, data, method = 'POST') {
  const headers = { Origin: origin };
  const recordPath = path.match(/^\/(semesters|subjects|deadlines|events)\/[^/?]+/u)?.[0];
  if (recordPath && ['PATCH', 'PUT', 'DELETE'].includes(method)) {
    const current = await request.get(origin + '/api' + recordPath);
    if (current.ok()) headers['X-Record-Version'] = String((await current.json()).version);
  }
  if (!['/auth/register', '/auth/login'].includes(path)) {
    const response = await request.get(origin + '/api/auth/csrf');
    if (!response.ok()) throw new Error('Unable to obtain test CSRF token');
    headers['X-CSRF-Token'] = (await response.json()).token;
  }
  const response = await request.fetch(origin + '/api' + path, { method, headers, data });
  if (!response.ok()) throw new Error(`Test setup failed: ${method} ${path} HTTP ${response.status()}`);
  return response.status() === 204 ? null : response.json();
}
