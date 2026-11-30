import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DAY = 86_400_000;
const vietnamOffset = 7 * 3_600_000;
export const localDay = (value = Date.now()) => new Date(value + vietnamOffset).toISOString().slice(0, 10);
export const localTime = (iso) => new Date(Date.parse(iso) + vietnamOffset).toISOString().slice(0, 16);
export const shiftDay = (day, count) => new Date(Date.parse(day + 'T00:00Z') + count * DAY).toISOString().slice(0, 10);
export const dayStart = (day) => new Date(day + 'T00:00:00+07:00').toISOString();

export function transaction(db, action) {
  if (db.isTransaction) return action();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL');
    transaction(db, () => {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'students'").get()) {
        db.exec(readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
      }
      db.exec(readFileSync(new URL('./migration.sql', import.meta.url), 'utf8'));
    });
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
