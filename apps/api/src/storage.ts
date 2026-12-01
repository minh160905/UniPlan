import { AsyncLocalStorage } from "node:async_hooks";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql, type SQL } from "drizzle-orm";
import * as schema from "./db/schema.js";
export const DAY = 86_400_000;
export const localDay = (value = Date.now()) =>
  new Date(value + 7 * 3_600_000).toISOString().slice(0, 10);
export const localTime = (iso: string) =>
  new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 16);
export const shiftDay = (day: string, count: number) =>
  new Date(Date.parse(day + "T00:00Z") + count * DAY)
    .toISOString()
    .slice(0, 10);
export const dayStart = (day: string) =>
  new Date(day + "T00:00:00+07:00").toISOString();
export type SQLValue = string | number | boolean | null;
type Orm = NodePgDatabase<typeof schema>;
type Executor = Pick<Orm, "execute" | "insert">;
pg.types.setTypeParser(1184, (value) => new Date(value).toISOString());
pg.types.setTypeParser(1082, (value) => value);
pg.types.setTypeParser(1083, (value) => value.slice(0, 5));
pg.types.setTypeParser(20, (value) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error("Unsafe integer");
  return n;
});
function parameterized(statement: string, values: SQLValue[]): SQL {
  const chunks = statement.split("?");
  if (chunks.length !== values.length + 1)
    throw new Error("SQL parameter count mismatch");
  const parts: SQL[] = [sql.raw(chunks[0])];
  values.forEach((value, i) =>
    parts.push(sql`${value}`, sql.raw(chunks[i + 1])),
  );
  return sql.join(parts, sql.raw(""));
}
export class Database {
  readonly pool: pg.Pool;
  readonly orm: Orm;
  private readonly context = new AsyncLocalStorage<Executor>();
  constructor(url: string) {
    if (!["postgres:", "postgresql:"].includes(new URL(url).protocol))
      throw new Error("DATABASE_URL must use PostgreSQL");
    this.pool = new pg.Pool({
      connectionString: url,
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
    });
    this.orm = drizzle(this.pool, { schema });
    this.pool.on("error", () =>
      console.error("PostgreSQL pool connection error"),
    );
  }
  private executor(): Executor {
    return this.context.getStore() ?? this.orm;
  }
  get queries(): Executor {
    return this.executor();
  }
  async all<T extends object = Record<string, unknown>>(
    statement: string,
    ...values: SQLValue[]
  ): Promise<T[]> {
    const result = await this.executor().execute(
      parameterized(statement, values),
    );
    // Drizzle execute uses its own PG parser overrides; normalize projected raw SQL too.
    for (const row of result.rows)
      for (const field of result.fields) {
        const value = row[field.name];
        if (typeof value !== "string") continue;
        if (field.dataTypeID === 1184)
          row[field.name] = new Date(value).toISOString();
        else if (field.dataTypeID === 1083) row[field.name] = value.slice(0, 5);
        else if (field.dataTypeID === 20) {
          const n = Number(value);
          if (!Number.isSafeInteger(n)) throw new Error("Unsafe integer");
          row[field.name] = n;
        }
      }
    // Repository projections are the sole typed SQL boundary; values are parameterized.
    return result.rows as unknown as T[];
  }
  async get<T extends object = Record<string, unknown>>(
    statement: string,
    ...values: SQLValue[]
  ): Promise<T | undefined> {
    return (await this.all<T>(statement, ...values))[0];
  }
  async run(statement: string, ...values: SQLValue[]) {
    const returnsId =
      /^\s*INSERT INTO (students|semesters|deadlines|calendar_events)\b/i.test(
        statement,
      );
    const result = await this.executor().execute(
      parameterized(statement + (returnsId ? " RETURNING id" : ""), values),
    );
    const row = result.rows[0];
    return {
      changes: result.rowCount ?? 0,
      lastInsertRowid: row && typeof row.id === "number" ? row.id : 0,
    };
  }
  async transaction<T>(action: () => Promise<T>): Promise<T> {
    if (this.context.getStore()) return action();
    return this.orm.transaction((tx) => this.context.run(tx, action));
  }
  async close() {
    await this.pool.end();
  }
}
export const openDatabase = (url: string) => new Database(url);
export const transaction = <T>(db: Database, action: () => Promise<T>) =>
  db.transaction(action);
export async function migrateDatabase(db: Database) {
  await migrate(db.orm, {
    migrationsFolder: fileURLToPath(new URL("../drizzle/", import.meta.url)),
  });
}
