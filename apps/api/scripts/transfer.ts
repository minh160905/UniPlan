import { DatabaseSync, backup } from "node:sqlite";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { config, projectRoot } from "../src/config.js";
import { openDatabase, migrateDatabase } from "../src/storage.js";
import { transferSqlite, TransferError } from "../src/sqlite-transfer.js";
const args = process.argv.slice(2);
const at = (name: string) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
};
const source = at("--source");
if (!source)
  throw new Error(
    "Use --source <SQLite file>; optional --dry-run and --report <file>",
  );
const original = resolve(projectRoot, source);
const output = resolve(projectRoot, at("--report") ?? "data/transfer-report.json");
const canonical = (path: string) => {
  const full = existsSync(path) ? realpathSync(path) : path;
  return process.platform === "win32" ? full.toLowerCase() : full;
};
if (canonical(original) === canonical(output))
  throw new Error("Report must not overwrite the SQLite source.");
const directory = resolve(projectRoot, "data/backups");
mkdirSync(directory, { recursive: true });
const snapshot = resolve(directory, "sqlite-" + Date.now() + ".sqlite");
if (canonical(snapshot) === canonical(output))
  throw new Error("Report must not overwrite the SQLite snapshot.");
mkdirSync(dirname(output), { recursive: true });
const db = openDatabase(config().DATABASE_URL);
let committed = false;
try {
  const read = new DatabaseSync(original, { readOnly: true });
  try {
    await backup(read, snapshot);
  } finally {
    read.close();
  }
  await migrateDatabase(db);
  const report = await transferSqlite(db, snapshot, args.includes("--dry-run"));
  committed = !report.dryRun;
  writeFileSync(output, JSON.stringify({ ...report, snapshot }, null, 2));
  console.log(
    JSON.stringify({
      verified: report.verified,
      dryRun: report.dryRun,
      rows: report.tables.reduce((s, t) => s + t.count, 0),
      skippedSessions: report.skippedSessions,
      checklistMismatches: report.checklistMismatches.length,
      report: output,
    }),
  );
} catch (error) {
  console.error(
    committed
      ? "Data transfer committed, but report could not be saved. Do not rerun; inspect the destination database."
      : error instanceof TransferError
      ? error.message
      : "Transfer failed. No source data was modified; incomplete data transactions were rolled back.",
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
