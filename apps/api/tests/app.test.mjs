import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { createApp, localDay, shiftDay } from "./runtime.mjs";

import { start } from "./http.mjs";
import { testDatabase } from "./database.mjs";
async function expect(client, status, path, method, data) {
  const res = await client(path, method, data);
  assert.equal(
    res.status,
    status,
    `${method ?? "GET"} ${path} → ${JSON.stringify(res.body)}`,
  );
  return res.body;
}
const password = "eight-more-characters!";

test("authentication, tenant isolation, planning, activity and export", async () => {
  const app = await start(":memory:");
  const a = app.client();
  const b = app.client();
  try {
    assert.equal((await a("/health")).status, 200);
    await expect(a, 401, "/semesters");
    assert.equal(
      (
        await a(
          "/auth/register",
          "POST",
          { name: "An", email: "an@example.test", password },
          { Origin: "https://example.test" },
        )
      ).status,
      403,
    );
    const user = await a("/auth/register", "POST", {
      name: "An",
      email: "an@example.test",
      password,
    });
    assert.equal(user.status, 201);
    assert.match(user.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
    assert.equal(user.body.email, "an@example.test");
    assert.equal(Object.hasOwn(user.body, "password_hash"), false);
    await expect(b, 409, "/auth/register", "POST", {
      name: "An khác",
      email: "AN@example.test",
      password,
    });
    await expect(b, 201, "/auth/register", "POST", {
      name: "Bình",
      email: "binh@example.test",
      password,
    });
    const profile = await expect(a, 200, "/users/me", "PATCH", {
      program: "Khoa học máy tính",
      theme: "dark",
      reminderDays: 7,
    });
    assert.equal(profile.reminderDays, 7);

    const today = localDay();
    const start = shiftDay(today, -2);
    const end = shiftDay(today, 40);
    await expect(a, 400, "/semesters", "POST", {
      name: "Ngày sai",
      start: "2026-02-30",
      end,
      state: "current",
    });
    const first = await expect(a, 201, "/semesters", "POST", {
      name: "Kỳ 1",
      start,
      end,
      state: "current",
    });
    const term = await expect(a, 201, "/semesters", "POST", {
      name: "Kỳ 2",
      start,
      end,
      state: "current",
    });
    assert.equal(
      (await expect(a, 200, "/semesters/" + first.id)).state,
      "archived",
    );
    const weekday = new Date(today + "T00:00Z").getUTCDay() || 7;
    const slot = {
      weekday,
      start: "07:30",
      end: "09:30",
      delivery: "campus",
      location: "B102",
    };
    await expect(b, 404, "/subjects", "POST", {
      semesterId: term.id,
      code: "WEB",
      name: "Web",
    });
    const course = await expect(a, 201, "/subjects", "POST", {
      semesterId: term.id,
      name: "Lập trình Web",
      code: "web",
      slots: [slot],
    });
    await expect(a, 409, "/subjects", "POST", {
      semesterId: term.id,
      name: "Khác",
      code: "WEB",
    });
    await expect(a, 400, "/subjects/" + course.id, "PATCH", {
      slots: [slot, { ...slot, start: "08:30", end: "11:30" }],
    });
    assert.equal(
      (await expect(a, 200, "/subjects/" + course.id)).slots.length,
      1,
    );
    await expect(b, 404, "/subjects/" + course.id);

    const item = {
      title: "=Đồ án Web",
      subjectId: course.id,
      dueAt: shiftDay(today, 1) + "T23:59",
      priority: "high",
      type: "project",
    };
    await expect(a, 400, "/deadlines", "POST", { ...item, progress: 101 });
    await expect(a, 400, "/deadlines", "POST", {
      ...item,
      resourceUrl: "javascript:alert(1)",
    });
    const task = await expect(a, 201, "/deadlines", "POST", {
      ...item,
      checklist: [{ text: "Thiết kế", done: true }, { text: "Kiểm thử" }],
    });
    assert.equal(task.progress, 50);
    assert.equal(task.reminderDays, 7);
    assert.equal(task.dueAt.slice(11, 16), "16:59");
    const overdue = await expect(a, 201, "/deadlines", "POST", {
      ...item,
      title: "Bài quá hạn",
      dueAt: start + "T08:00",
    });
    assert.equal(overdue.status, "overdue");
    await expect(a, 400, "/deadlines?from=2026-03-02&to=2026-02-01");
    assert.equal(
      (
        await expect(
          a,
          200,
          "/deadlines?type=project&status=in_progress&priority=high&search=WEB",
        )
      ).length,
      1,
    );
    assert.equal((await expect(a, 200, "/deadlines?period=next7")).length, 1);
    await expect(b, 404, "/deadlines/" + task.id, "PATCH", { title: "Khác" });
    await expect(b, 404, "/deadlines/" + task.id, "DELETE");
    await expect(b, 404, `/deadlines/${task.id}/checklist`, "PUT", {
      checklist: [],
    });
    await expect(b, 404, `/deadlines/${task.id}/duplicate`, "POST");
    assert.equal((await expect(b, 200, "/deadlines")).length, 0);
    const copy = await expect(
      a,
      201,
      `/deadlines/${task.id}/duplicate`,
      "POST",
    );
    assert.equal(copy.progress, 0);
    assert.notEqual(copy.id, task.id);
    assert.equal(
      (
        await expect(a, 200, `/deadlines/${task.id}/checklist`, "PUT", {
          checklist: task.checklist.map((c) => ({ ...c, done: true })),
        })
      ).status,
      "completed",
    );
    assert.equal(
      (
        await expect(a, 200, `/deadlines/${copy.id}/status`, "PATCH", {
          status: "in_progress",
          progress: 25,
        })
      ).progress,
      0,
    );
    assert.equal(
      (
        await expect(a, 200, `/deadlines/${overdue.id}/status`, "PATCH", {
          status: "completed",
        })
      ).onTime,
      false,
    );

    const event = await expect(a, 201, "/events", "POST", {
      subjectId: course.id,
      title: "Ôn tập",
      kind: "review",
      startAt: today + "T15:30",
      endAt: today + "T16:30",
    });
    await expect(a, 400, "/events/" + event.id, "PATCH", {
      endAt: today + "T15:00",
    });
    await expect(b, 404, "/events/" + event.id);
    const calendar = await expect(
      a,
      200,
      `/calendar?from=${today}&to=${shiftDay(today, 1)}&semesterId=${term.id}`,
    );
    assert.deepEqual([...new Set(calendar.map((c) => c.category))].sort(), [
      "class",
      "deadline",
      "event",
    ]);
    await expect(
      b,
      404,
      `/calendar?from=${today}&to=${today}&semesterId=${term.id}`,
    );
    const report = await expect(
      a,
      200,
      "/statistics/overview?semesterId=" + term.id,
    );
    assert.equal(report.total, 3);
    assert.equal(report.onTime, 1);
    assert.equal(report.late, 1);
    assert.equal(report.counts.pending, 1);
    assert.equal((await expect(a, 200, "/notifications")).unread, 1);
    assert.equal(
      (await expect(a, 200, `/notifications/${copy.id}/read`, "POST")).unread,
      0,
    );
    assert.match(await expect(a, 200, "/exports/csv"), /"'=Đồ án Web/);
    assert.match(
      await expect(a, 200, "/exports/ics"),
      /BEGIN:VCALENDAR[\s\S]*SUMMARY:Ôn tập/,
    );
    assert.equal((await expect(a, 200, "/exports/json")).deadlines.length, 3);
    assert.equal((await expect(b, 200, "/exports/json")).deadlines.length, 0);

    await expect(a, 204, "/subjects/" + course.id, "DELETE");
    await expect(a, 404, "/deadlines/" + task.id);
    await expect(a, 404, "/events/" + event.id);
    const other = app.client();
    await expect(other, 200, "/auth/login", "POST", {
      email: "an@example.test",
      password,
      remember: true,
    });
    await expect(a, 200, "/users/me/password", "PUT", {
      currentPassword: password,
      newPassword: "another-valid-password",
    });
    await expect(other, 401, "/users/me");
    await expect(a, 204, "/auth/logout", "POST");
    await expect(a, 401, "/auth/login", "POST", {
      email: "an@example.test",
      password,
    });
    await expect(a, 200, "/auth/login", "POST", {
      email: "an@example.test",
      password: "another-valid-password",
    });
  } finally {
    await app.close();
  }
});

test("demo and legacy imports are isolated, transactional and persistent after restart", async () => {
  const target = await testDatabase();
  const file = target.url;
  let app = await start(file);
  try {
    const a = app.client();
    const b = app.client();
    const login = { email: "demo-test@example.test", password };
    await expect(a, 201, "/auth/register", "POST", { name: "Demo", ...login });
    await expect(b, 201, "/auth/register", "POST", {
      name: "Khác",
      email: "other-test@example.test",
      password,
    });
    const sample = await expect(a, 201, "/imports/demo", "POST");
    assert.equal(sample.semesters, 3);
    assert.ok(sample.deadlines > 70);
    assert.ok(sample.events > 20);
    assert.equal(
      (await expect(a, 200, "/semesters")).find(
        (row) => row.state === "current",
      ).deadlineCount,
      70,
    );
    await expect(a, 409, "/imports/demo", "POST");
    assert.equal((await expect(b, 200, "/semesters")).length, 0);
    const legacy = {
      deadlines: [
        {
          title: "Bài cũ",
          subject: "one",
          due: localDay() + "T23:59",
          progress: 0,
        },
      ],
      subjects: [{ id: "other", code: "OLD", name: "Môn cũ" }],
    };
    await expect(b, 400, "/imports/browser", "POST", legacy);
    assert.equal((await expect(b, 200, "/semesters")).length, 0);
    legacy.subjects[0].id = "one";
    assert.equal(
      (await expect(b, 201, "/imports/browser", "POST", legacy)).deadlines,
      1,
    );
    await app.close();
    app = await start(file);
    const fresh = app.client();
    await expect(fresh, 200, "/auth/login", "POST", login);
    assert.deepEqual(await expect(fresh, 200, "/imports"), ["demo"]);
    assert.equal(
      (await expect(fresh, 200, "/statistics/overview")).total,
      sample.deadlines,
    );
  } finally {
    await app.close();
    await target.dispose();
  }
});
