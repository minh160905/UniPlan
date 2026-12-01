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
    let cookie;
    return async (path, method = "GET", data, extraHeaders = {}) => {
      const headers = { Origin: origin, ...extraHeaders };
      if (cookie) headers.Cookie = cookie;
      if (data !== undefined) headers["Content-Type"] = "application/json";
      if (
        cookie &&
        !["GET", "HEAD"].includes(method) &&
        !["/auth/login", "/auth/register"].includes(path) &&
        !("X-CSRF-Token" in extraHeaders)
      ) {
        const token = await fetch(origin + "/api/auth/csrf", {
          headers: { Cookie: cookie },
        });
        if (token.ok) headers["X-CSRF-Token"] = (await token.json()).token;
      }
      const res = await fetch(origin + "/api" + path, {
        method,
        headers,
        body: data === undefined ? undefined : JSON.stringify(data),
      });
      if (res.headers.has("set-cookie"))
        cookie = res.headers.get("set-cookie").split(";")[0];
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
