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
  await admin.query(`CREATE DATABASE "${name}"`);
  parsed.pathname = "/" + name;
  return {
    url: parsed.href,
    async dispose() {
      await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      await admin.end();
    },
  };
}
