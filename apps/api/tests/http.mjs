import { once } from "node:events";
import { createApp, openDatabase, migrateDatabase } from "./runtime.mjs";
import { testDatabase } from "./database.mjs";
export async function start(url, options = {}) {
  const target = !url || url === ":memory:" ? await testDatabase() : null;
  const db = openDatabase(target?.url ?? url);
  await migrateDatabase(db);
  const server = createApp({ database: db, ...options });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const client = () => {
    const cookies = new Map();
    return async (path, method = "GET", data, extraHeaders = {}) => {
      const headers = { Origin: origin, ...extraHeaders };
      if (cookies.size) headers.Cookie = [...cookies].map(([key, value]) => key + '=' + value).join('; ');
      if (data !== undefined) headers["Content-Type"] = "application/json";
      const recordPath = path.match(/^\/(semesters|subjects|deadlines|events)\/[^/?]+/u)?.[0];
      if (recordPath && ['PATCH', 'PUT', 'DELETE'].includes(method) && !('X-Record-Version' in extraHeaders)) {
        const current = await fetch(origin + '/api' + recordPath, { headers });
        if (current.ok) headers['X-Record-Version'] = String((await current.json()).version);
      }
      if (
        cookies.has('uniplan_session') &&
        !["GET", "HEAD"].includes(method) &&
        !["/auth/login", "/auth/register"].includes(path) &&
        !("X-CSRF-Token" in extraHeaders)
      ) {
        const token = await fetch(origin + "/api/auth/csrf", {
          headers: { Cookie: headers.Cookie },
        });
        if (token.ok) headers["X-CSRF-Token"] = (await token.json()).token;
      }
      const res = await fetch(origin + "/api" + path, {
        method,
        headers,
        body: data === undefined ? undefined : JSON.stringify(data),
      });
      for (const value of res.headers.getSetCookie()) {
        const pair = value.split(';')[0], split = pair.indexOf('=');
        const key = pair.slice(0, split), content = pair.slice(split + 1);
        if (!content) cookies.delete(key);
        else cookies.set(key, content);
      }
      const text = await res.text();
      return {
        status: res.status,
        body: res.headers.get("content-type")?.startsWith("application/json")
          ? JSON.parse(text)
          : text,
        headers: res.headers,
      };
    };
  };
  let closed = false;
  return {
    client,
    origin,
    db,
    async close() {
      if (closed) return;
      closed = true;
      await new Promise((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
      await db.close();
      if (target) await target.dispose();
    },
  };
}
