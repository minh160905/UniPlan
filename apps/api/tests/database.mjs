import { randomUUID } from "node:crypto";
import pg from "pg";
import "../src/config.ts";
export async function testDatabase() {
  const base = process.env.TEST_DATABASE_URL;
  if (!base)
    throw Error(
      "TEST_DATABASE_URL is required; tests never use the application DB",
    );
  const parsed = new URL(base);
  if (!parsed.pathname.split("/").at(-1).startsWith("uniplan_test"))
    throw Error("Use a dedicated uniplan_test database");
  if (base === process.env.DATABASE_URL)
    throw Error("Test and application DB must differ");
  const admin = new pg.Pool({ connectionString: base });
  const name = "uniplan_test_" + randomUUID().replaceAll("-", "");
  try { await admin.query(`CREATE DATABASE "${name}"`); }
  catch (error) { await admin.end(); throw error; }
  parsed.pathname = "/" + name;
  let disposal;
  return {
    url: parsed.href,
    dispose() {
      // Fixtures must close their pools first. FORCE unnecessarily requests backend
      // termination privileges and can race a backend that is still exiting.
      // Plain DROP waits for exiting backends and reports genuinely leaked sessions.
      return disposal ??= (async () => {
        try { await admin.query(`DROP DATABASE "${name}"`); }
        finally { await admin.end(); }
      })();
    },
  };
}
