import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import pg from "pg";
const root = fileURLToPath(new URL("../", import.meta.url));
const directory = resolve(root, "data/postgres");
if (!directory.startsWith(root)) throw Error("Invalid cluster directory");
const bin = process.env.PG_BIN ?? "C:/Program Files/PostgreSQL/17/bin";
const exe = (name) => resolve(bin, name + ".exe");
const secretPath = resolve(root, "data/postgres-secrets.local");
mkdirSync(resolve(root, "data"), { recursive: true });
const secrets = existsSync(secretPath)
  ? JSON.parse(readFileSync(secretPath, "utf8"))
  : {
      admin: randomBytes(24).toString("hex"),
      app: randomBytes(24).toString("hex"),
      test: randomBytes(24).toString("hex"),
    };
if (!existsSync(secretPath))
  writeFileSync(secretPath, JSON.stringify(secrets), { mode: 0o600 });
const passwordFile = resolve(root, "data/postgres-admin-password.local");
writeFileSync(passwordFile, secrets.admin, { mode: 0o600 });
if (!existsSync(resolve(directory, "PG_VERSION")))
  execFileSync(
    exe("initdb"),
    [
      "-D",
      directory,
      "-U",
      "uniplan_admin",
      "--auth=scram-sha-256",
      "--encoding=UTF8",
      "--locale=C",
      "--pwfile=" + passwordFile,
    ],
    { windowsHide: true, stdio: "inherit" },
  );
const status = spawnSync(exe("pg_ctl"), ["-D", directory, "status"], {
  windowsHide: true,
  stdio: "ignore",
});
if (status.status !== 0)
  execFileSync(
    exe("pg_ctl"),
    [
      "-D",
      directory,
      "-o",
      "-p 55432 -h 127.0.0.1",
      "-l",
      resolve(root, "data/postgres.log"),
      "-w",
      "start",
    ],
    { windowsHide: true, stdio: "inherit" },
  );
const admin = new pg.Pool({
  host: "127.0.0.1",
  port: 55432,
  user: "uniplan_admin",
  password: secrets.admin,
  database: "postgres",
});
try {
  for (const [role, key, createdb] of [
    ["uniplan_app", "app", false],
    ["uniplan_test", "test", true],
  ]) {
    if (
      !(await admin.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [role]))
        .rowCount
    )
      await admin.query(
        `CREATE ROLE ${role} LOGIN NOSUPERUSER ${createdb ? "CREATEDB" : "NOCREATEDB"} PASSWORD '${secrets[key]}'`,
      );
    if (
      !(await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [role]))
        .rowCount
    )
      await admin.query(`CREATE DATABASE ${role} OWNER ${role}`);
  }
  const file = resolve(root, ".env.local");
  if (!existsSync(file))
    writeFileSync(
      file,
      `DATABASE_URL=postgresql://uniplan_app:${secrets.app}@127.0.0.1:55432/uniplan_app\nTEST_DATABASE_URL=postgresql://uniplan_test:${secrets.test}@127.0.0.1:55432/uniplan_test\nUNIPLAN_PORT=3101\nAPP_ORIGINS=http://127.0.0.1:3101,http://127.0.0.1:5173,http://127.0.0.1:5174\n`,
      { mode: 0o600 },
    );
  console.log(
    "Private PostgreSQL ready at 127.0.0.1:55432. Credentials are local and ignored by Git.",
  );
} finally {
  await admin.end();
}
