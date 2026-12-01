import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { type Database, type SQLValue, transaction } from "./storage.js";
export class TransferError extends Error {}
const specs = [
  {
    table: "students",
    columns: [
      "id",
      "name",
      "email",
      "program",
      "theme",
      "reminder_days",
      "notifications_enabled",
    ],
    keys: ["id"],
  },
  {
    table: "credentials",
    columns: ["student_id", "password_hash"],
    keys: ["student_id"],
  },
  {
    table: "semesters",
    columns: ["id", "student_id", "name", "start_date", "end_date", "state"],
    keys: ["id"],
  },
  {
    table: "subjects",
    columns: [
      "id",
      "student_id",
      "semester_id",
      "code",
      "name",
      "lecturer",
      "location",
      "color",
      "note",
    ],
    keys: ["id"],
  },
  {
    table: "class_slots",
    columns: [
      "id",
      "subject_id",
      "weekday",
      "starts_at",
      "ends_at",
      "delivery",
      "location",
    ],
    keys: ["id"],
  },
  {
    table: "deadlines",
    columns: [
      "id",
      "student_id",
      "semester_id",
      "subject_id",
      "title",
      "description",
      "type",
      "due_at",
      "priority",
      "progress",
      "estimated_hours",
      "reminder_days",
      "resource_url",
      "completed_at",
    ],
    keys: ["id"],
  },
  {
    table: "checklist_items",
    columns: ["deadline_id", "position", "title", "done"],
    keys: ["deadline_id", "position"],
  },
  {
    table: "calendar_events",
    columns: [
      "id",
      "student_id",
      "semester_id",
      "subject_id",
      "title",
      "kind",
      "starts_at",
      "ends_at",
      "location",
    ],
    keys: ["id"],
  },
  {
    table: "notification_reads",
    columns: ["student_id", "deadline_id", "due_at"],
    keys: ["student_id", "deadline_id", "due_at"],
  },
  {
    table: "imports",
    columns: ["student_id", "source"],
    keys: ["student_id", "source"],
  },
] as const;
type Table = (typeof specs)[number]["table"];
type Row = Record<string, SQLValue>;
export interface TransferReport {
  dryRun: boolean;
  tables: { table: string; count: number; sha256: string }[];
  skippedSessions: number;
  checklistMismatches: { id: number; stored: number; calculated: number }[];
  verified: boolean;
}
class DryRun extends Error {
  constructor(readonly report: TransferReport) {
    super("dry-run");
  }
}
function normalize(
  table: Table,
  row: Record<string, unknown>,
  columns: readonly string[],
): Row {
  const out: Row = {};
  for (const key of columns) {
    let value = row[key];
    if (
      (table === "students" && key === "notifications_enabled") ||
      (table === "checklist_items" && key === "done")
    )
      value = Boolean(value);
    if (
      value !== null &&
      ["due_at", "completed_at", "starts_at", "ends_at"].includes(key)
    ) {
      if (table === "class_slots") value = String(value).slice(0, 5);
      else {
        const date = new Date(String(value));
        if (!Number.isFinite(+date))
          throw new TransferError("Invalid timestamp in " + table);
        value = date.toISOString();
      }
    }
    if (
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean" &&
      value !== null
    )
      throw new TransferError("Unsupported value in " + table + "." + key);
    out[key] = value;
  }
  return out;
}
function sorted(rows: Row[], keys: readonly string[]) {
  return rows.sort((a, b) =>
    JSON.stringify(keys.map((k) => a[k])).localeCompare(
      JSON.stringify(keys.map((k) => b[k])),
    ),
  );
}
export async function transferSqlite(
  db: Database,
  sourcePath: string,
  dryRun = false,
): Promise<TransferReport> {
  const source = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    const data = new Map<Table, Row[]>();
    for (const spec of specs) {
      const exists = source
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
        .get(spec.table);
      const rows = exists
        ? source
            .prepare(
              "SELECT " +
                spec.columns.map((c) => '"' + c + '"').join(",") +
                " FROM " +
                spec.table,
            )
            .all()
        : [];
      data.set(
        spec.table,
        sorted(
          rows.map((row) => normalize(spec.table, row, spec.columns)),
          spec.keys,
        ),
      );
    }
    const emails = new Set<string>();
    for (const row of data.get("students") ?? []) {
      const email = String(row.email).trim().toLowerCase();
      if (emails.has(email))
        throw new TransferError("Duplicate normalized email");
      emails.add(email);
    }
    for (const row of data.get("credentials") ?? [])
      if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(String(row.password_hash)))
        throw new TransferError(
          "Unsupported credential hash for student " + row.student_id,
        );
    const report: TransferReport = {
      dryRun,
      tables: [],
      skippedSessions: 0,
      checklistMismatches: [],
      verified: false,
    };
    if (
      source.prepare("SELECT 1 FROM sqlite_master WHERE name='sessions'").get()
    )
      report.skippedSessions = Number(
        source.prepare("SELECT count(*) AS count FROM sessions").get()?.count ??
          0,
      );
    for (const row of data.get("deadlines") ?? []) {
      const list = (data.get("checklist_items") ?? []).filter(
        (s) => s.deadline_id === row.id,
      );
      if (list.length) {
        const calculated = Math.round(
          (100 * list.filter((s) => s.done).length) / list.length,
        );
        if (calculated !== row.progress)
          report.checklistMismatches.push({
            id: Number(row.id),
            stored: Number(row.progress),
            calculated,
          });
      }
    }
    return await transaction(db, async () => {
      await db.get("LOCK TABLE students IN ACCESS EXCLUSIVE MODE");
      if (
        Number(
          (
            await db.get<{ count: number }>(
              "SELECT count(*) AS count FROM students",
            )
          )?.count,
        ) !== 0
      )
        throw new TransferError(
          "Destination must be empty; no data was overwritten",
        );
      for (const spec of specs) {
        const rows = data.get(spec.table) ?? [];
        for (const row of rows)
          await db.run(
            `INSERT INTO ${spec.table} (${spec.columns.join(",")}) VALUES (${spec.columns.map(() => "?").join(",")})`,
            ...spec.columns.map((key) => row[key]),
          );
        const actual = sorted(
          (
            await db.all(`SELECT ${spec.columns.join(",")} FROM ${spec.table}`)
          ).map((row) => normalize(spec.table, row, spec.columns)),
          spec.keys,
        );
        const expected = JSON.stringify(rows);
        if (JSON.stringify(actual) !== expected)
          throw new TransferError("Value comparison failed for " + spec.table);
        report.tables.push({
          table: spec.table,
          count: rows.length,
          sha256: createHash("sha256").update(expected).digest("hex"),
        });
      }
      report.verified = true;
      if (dryRun) throw new DryRun(report);
      for (const table of [
        "students",
        "semesters",
        "class_slots",
        "deadlines",
        "calendar_events",
      ])
        await db.get(
          `SELECT setval(pg_get_serial_sequence('${table}','id'),coalesce(max(id),1),count(*)>0) FROM ${table}`,
        );
      return report;
    });
  } catch (error) {
    if (error instanceof DryRun) return error.report;
    throw error;
  } finally {
    source.close();
  }
}
