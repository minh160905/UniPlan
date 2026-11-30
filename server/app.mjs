import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuth } from './auth.mjs';
import { importBrowser, importDemo } from './imports.mjs';
import { createPlanner } from './planner.mjs';
import { exportData, markReminders, reminders, statistics } from './reports.mjs';
import { openDatabase } from './storage.mjs';
import { ApiError, object, reject } from './validation.mjs';

const defaultDatabase = fileURLToPath(new URL('../data/uniplan.sqlite', import.meta.url));
const defaultSeed = fileURLToPath(new URL('../database/uniplan-demo.sqlite', import.meta.url));
const defaultDist = fileURLToPath(new URL('../dist/', import.meta.url));
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

async function parseBody(req, max = 96 * 1024) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) reject('Gửi dữ liệu dưới dạng JSON.', 415);
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > max) {
      req.resume();
      reject('Dữ liệu gửi lên vượt quá giới hạn.', 413);
    }
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { reject('JSON không hợp lệ.'); }
  return object(value);
}

function send(res, status, data) {
  if (status === 204) { res.writeHead(204).end(); return; }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
}

export function createApp({ database = defaultDatabase, seed = defaultSeed, dist = defaultDist, secureCookie = false } = {}) {
  if (database !== ':memory:' && resolve(database) === resolve(seed)) throw new Error('Hãy chọn tệp SQLite riêng cho ứng dụng.');
  const db = openDatabase(database);
  const auth = createAuth(db, secureCookie);
  const planner = createPlanner(db);
  const routes = [];
  function route(method, path, handler, { publicRoute = false, status = 200, body = false } = {}) {
    const names = [];
    const pattern = path.split('/').map((part) => {
      if (!part.startsWith(':')) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      names.push(part.slice(1));
      return '([^/]+)';
    }).join('/');
    routes.push({ method, pattern: new RegExp(`^/api${pattern}/?$`), names, handler, publicRoute, status, body });
  }
  function crud(path, { list, detail, save, remove }) {
    route('GET', path, ({ uid, query }) => list(uid, query));
    route('POST', path, ({ uid, input }) => save(uid, input), { status: 201, body: true });
    route('GET', path + '/:id', ({ uid, params }) => detail(uid, params.id));
    for (const method of ['PATCH', 'PUT']) {
      route(method, path + '/:id', ({ uid, params, input }) => save(uid, input, detail(uid, params.id)), { body: true });
    }
    route('DELETE', path + '/:id', ({ uid, params }) => remove(uid, params.id), { status: 204 });
  }
  route('GET', '/health', () => ({ status: 'ok' }), { publicRoute: true });
  route('POST', '/auth/register', ({ input, req, res }) => auth.register(input, req, res), { publicRoute: true, body: true, status: 201 });
  route('POST', '/auth/login', ({ input, req, res }) => auth.login(input, req, res), { publicRoute: true, body: true });
  route('POST', '/auth/logout', ({ req, res }) => auth.logout(req, res), { publicRoute: true, status: 204 });
  route('GET', '/users/me', ({ uid }) => auth.profile(uid));
  for (const method of ['PATCH', 'PUT']) route(method, '/users/me', ({ uid, input }) => auth.update(uid, input), { body: true });
  route('PUT', '/users/me/password', ({ uid, input, req, res }) => auth.changePassword(uid, input, req, res), { body: true });

  crud('/semesters', { list: planner.semesters, detail: planner.semester, save: planner.saveSemester, remove: planner.deleteSemester });
  crud('/subjects', { list: planner.subjects, detail: planner.subject, save: planner.saveSubject, remove: planner.deleteSubject });
  crud('/deadlines', { list: planner.listDeadlines, detail: planner.deadline, save: planner.saveDeadline, remove: planner.deleteDeadline });
  crud('/events', { list: planner.events, detail: planner.event, save: planner.saveEvent, remove: planner.deleteEvent });
  route('PATCH', '/deadlines/:id/status', ({ uid, input, params }) => planner.changeStatus(uid, params.id, input), { body: true });
  route('PUT', '/deadlines/:id/checklist', ({ uid, input, params }) => planner.saveChecklist(uid, params.id, input), { body: true });
  route('POST', '/deadlines/:id/duplicate', ({ uid, params }) => planner.duplicate(uid, params.id), { status: 201 });
  route('GET', '/calendar', ({ uid, query }) => planner.calendar(uid, query));
  route('GET', '/statistics/overview', ({ uid, query }) => statistics(planner, uid, query));
  route('GET', '/notifications', ({ uid }) => reminders(db, planner, uid));
  route('POST', '/notifications/read', ({ uid }) => markReminders(db, planner, uid));
  route('POST', '/notifications/:id/read', ({ uid, params }) => markReminders(db, planner, uid, params.id));
  route('GET', '/imports', ({ uid }) => db.prepare('SELECT source FROM imports WHERE student_id = ?').all(uid).map((row) => row.source));
  route('POST', '/imports/demo', ({ uid }) => importDemo(db, uid, seed), { status: 201 });
  route('POST', '/imports/browser', ({ uid, input }) => importBrowser(db, planner, uid, input), { status: 201, body: 1024 * 1024 });
  for (const format of ['json', 'csv', 'ics']) {
    route('GET', `/exports/${format}`, ({ uid, res }) => {
      const file = exportData(planner, uid, format, auth.profile(uid));
      res.writeHead(200, { 'Content-Type': file.type, 'Content-Disposition': `attachment; filename="uniplan.${format}"` }).end(file.body);
    });
  }

  const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    try {
      let url;
      try { url = new URL(req.url, 'http://localhost'); } catch { reject('Đường dẫn không hợp lệ.'); }
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        res.setHeader('Cache-Control', 'no-store');
        if (!['GET', 'HEAD'].includes(req.method)) {
          const expectedOrigin = `${secureCookie ? 'https' : 'http'}://${req.headers.host}`;
          if ((req.headers.origin && req.headers.origin !== expectedOrigin) || req.headers['sec-fetch-site'] === 'cross-site') {
            reject('Yêu cầu từ trang web khác bị từ chối.', 403);
          }
        }
        const matched = routes.find((entry) => req.method === entry.method && entry.pattern.test(url.pathname));
        if (!matched) reject('Không tìm thấy API.', 404);
        const values = url.pathname.match(matched.pattern).slice(1);
        const params = Object.fromEntries(values.map((value, i) => {
          try { return [matched.names[i], decodeURIComponent(value)]; } catch { reject('Đường dẫn không hợp lệ.'); }
        }));
        const uid = auth.session(req);
        if (!uid && !matched.publicRoute) reject('Vui lòng đăng nhập.', 401);
        const input = matched.body ? await parseBody(req, matched.body === true ? undefined : matched.body) : undefined;
        const result = await matched.handler({ uid, req, res, query: url.searchParams, params, input });
        if (!res.writableEnded) send(res, matched.status, result);
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) reject('Phương thức không được hỗ trợ.', 405);
      let file = 'index.html';
      if (/^\/assets\/[\w.-]+$/.test(url.pathname)) file = url.pathname.slice(1);
      else if (extname(url.pathname)) reject('Không tìm thấy tệp.', 404);
      const bytes = await readFile(resolve(dist, file)).catch((error) => {
        if (error.code === 'ENOENT') reject(file === 'index.html' ? 'Chưa có bản build frontend. Hãy chạy npm run build.' : 'Không tìm thấy tệp.', file === 'index.html' ? 503 : 404);
        throw error;
      });
      res.writeHead(200, {
        'Content-Type': contentTypes[extname(file)] || 'application/octet-stream',
        'Cache-Control': file === 'index.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        'Content-Length': bytes.length,
      }).end(req.method === 'GET' ? bytes : undefined);
    } catch (error) {
      if (res.headersSent || res.destroyed) { res.destroy(); return; }
      if (error instanceof ApiError) send(res, error.status, { message: error.message });
      else {
        console.error(error);
        send(res, 500, { message: 'Máy chủ gặp lỗi. Vui lòng thử lại.' });
      }
    }
  });
  server.once('close', () => db.close());
  return server;
}
