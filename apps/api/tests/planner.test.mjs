import assert from "node:assert/strict";
import { test } from "vitest";
import {
  createPlanner,
  statistics,
  localDay,
  openDatabase,
  shiftDay,
} from "./runtime.mjs";
import { migrateDatabase } from "./runtime.mjs";
import { testDatabase } from "./database.mjs";
async function fixture(t) {
  const target = await testDatabase();
  const db = openDatabase(target.url);
  await migrateDatabase(db);
  t.onTestFinished(async () => {
    await db.close();
    await target.dispose();
  });
  const uid = (
    await db.run(
      "INSERT INTO students (name,email,program) VALUES (?,?,?)",
      "Review",
      "review@example.test",
      "Test",
    )
  ).lastInsertRowid;
  const planner = createPlanner(db);
  const day = localDay();
  const term = await planner.saveSemester(uid, {
    name: "Review",
    start: shiftDay(day, -100),
    end: shiftDay(day, 100),
    state: "current",
  });
  const subject = await planner.saveSubject(uid, {
    semesterId: term.id,
    code: "TEST",
    name: "Review",
  });
  const task = (input = {}) =>
    planner.saveDeadline(uid, {
      subjectId: subject.id,
      title: "Task",
      dueAt: day + "T23:59",
      ...input,
    });
  return { db, uid, planner, day, term, task };
}
test("existing checklists control progress through edits, status changes and reopening", async (t) => {
  const { uid, planner: p, task } = await fixture(t);
  let item = await task({
    checklist: [
      { text: "A", done: true },
      { text: "B", done: false },
    ],
  });
  item = await p.saveDeadline(uid, { title: "Renamed", progress: 80 }, item);
  assert.equal(item.progress, 50);
  assert.equal(item.checklist.filter((step) => step.done).length, 1);
  item = await p.saveChecklist(uid, item.id, { checklist: item.checklist });
  assert.equal(item.progress, 50);
  item = await p.changeStatus(uid, item.id, {
    status: "in_progress",
    progress: 80,
  });
  assert.equal(item.progress, 50);
  item = await p.changeStatus(uid, item.id, { status: "completed" });
  assert.equal(item.progress, 100);
  assert.ok(item.completedAt);
  assert.ok(item.checklist.every((step) => step.done));
  item = await p.changeStatus(uid, item.id, { status: "in_progress" });
  assert.equal(item.progress, 0);
  assert.equal(item.completedAt, null);
  assert.ok(item.checklist.every((step) => !step.done));
  item = await p.saveChecklist(uid, item.id, {
    checklist: [
      { text: "A", done: true },
      { text: "B", done: false },
    ],
  });
  item = await p.changeStatus(uid, item.id, { status: "pending" });
  assert.equal(item.progress, 0);
  assert.ok(item.checklist.every((step) => !step.done));
  item = await p.saveChecklist(uid, item.id, { checklist: [] });
  item = await p.saveDeadline(uid, { progress: 80 }, item);
  assert.equal(item.progress, 80);
  assert.equal(
    (
      await p.changeStatus(uid, item.id, {
        status: "in_progress",
        progress: 25,
      })
    ).progress,
    25,
  );
});
test("recent statistics count completions by completion date, including late work", async (t) => {
  const { uid, planner: p, day, term, task } = await fixture(t);
  await task({ dueAt: shiftDay(day, -60) + "T23:59", progress: 100 });
  await task({ dueAt: shiftDay(day, 60) + "T23:59", progress: 100 });
  await task({ dueAt: shiftDay(day, -60) + "T23:59" });
  await task();
  const query = new URLSearchParams({
    semesterId: term.id,
    from: shiftDay(day, -29),
    to: day,
  });
  const report = await statistics(p, uid, query);
  assert.equal(report.total, 3);
  assert.equal(report.counts.completed, 2);
  assert.equal(report.onTime, 1);
  assert.equal(report.late, 1);
  assert.equal(report.activity.find((entry) => entry.day === day).count, 2);
  assert.deepEqual(report.activityRange, { start: shiftDay(day, -29), end: day });
  assert.equal(report.activity.length % 7, 0);
  assert.equal(
    report.weeks.reduce((sum, week) => sum + week.completed, 0),
    2,
  );
  assert.equal(report.streak, 1);
});
test("statistics respect inclusive Vietnam dates, semester scope and invalid ranges", async (t) => {
  const { db, uid, planner: p, day, term, task } = await fixture(t);
  const inside = await task({ progress: 100 });
  const outside = await task({ progress: 100 });
  const previous = shiftDay(day, -1);
  await db.run(
    "UPDATE deadlines SET completed_at = ? WHERE id = ?",
    new Date(day + "T00:00:00+07:00").toISOString(),
    inside.id,
  );
  await db.run(
    "UPDATE deadlines SET completed_at = ? WHERE id = ?",
    new Date(previous + "T23:59:59+07:00").toISOString(),
    outside.id,
  );
  const query = new URLSearchParams({
    semesterId: term.id,
    from: day,
    to: day,
  });
  const report = await statistics(p, uid, query);
  assert.equal(report.total, 1);
  assert.equal(report.counts.completed, 1);
  assert.equal(report.activity.find((entry) => entry.day === day).count, 1);
  // On a Monday the grid starts today, so yesterday has no cell at all.
  assert.equal(report.activity.find((entry) => entry.day === shiftDay(day, -1))?.count ?? 0, 0);
  assert.equal(report.longestStreak, 1);
  assert.equal(
    (await statistics(p, uid, new URLSearchParams({ semesterId: term.id })))
      .total,
    2,
  );
  const other = await p.saveSemester(uid, {
    name: "Other",
    start: day,
    end: shiftDay(day, 10),
  });
  assert.equal(
    (await statistics(p, uid, new URLSearchParams({ semesterId: other.id })))
      .total,
    0,
  );
  await assert.rejects(
    async () =>
      await statistics(
        p,
        uid,
        new URLSearchParams({ from: day, to: previous }),
      ),
    { status: 400 },
  );
  await assert.rejects(
    async () =>
      await statistics(p, uid, new URLSearchParams({ from: "2026-02-30" })),
    { status: 400 },
  );
});
