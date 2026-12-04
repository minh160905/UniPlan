import assert from "node:assert/strict";
import { test } from "vitest";
import { start } from "./http.mjs";
import { localDay, shiftDay } from "./runtime.mjs";
const account = {
  name: "Security",
  email: "security@example.test",
  password: "security-password-example",
};
test("CSRF is bound to session, rotates after login/password and rejects cross-site writes", async () => {
  const app = await start();
  try {
    const a = app.client(),
      b = app.client();
    const registered = await a("/auth/register", "POST", account);
    assert.equal(registered.status, 201);
    const cookie = registered.headers.get("set-cookie").split(";")[0];
    const token = (await a("/auth/csrf")).body.token;
    assert.match(token, /^[a-f0-9]{64}$/);
    const data = {
      name: "Sec",
      start: localDay(),
      end: shiftDay(localDay(), 10),
    };
    const raw = (csrf, extra = {}) =>
      fetch(app.origin + "/api/semesters", {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: app.origin,
          "Content-Type": "application/json",
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
          ...extra,
        },
        body: JSON.stringify(data),
      });
    assert.equal((await raw()).status, 403);
    assert.equal((await raw("0".repeat(64))).status, 403);
    assert.equal(
      (await raw(token, { "Sec-Fetch-Site": "cross-site" })).status,
      403,
    );
    assert.equal((await raw(token)).status, 201);
    const other = await b("/auth/register", "POST", {
      ...account,
      email: "other@example.test",
    });
    const otherCookie = other.headers.get("set-cookie").split(";")[0];
    assert.notEqual((await b("/auth/csrf")).body.token, token);
    assert.equal(
      (
        await fetch(app.origin + "/api/users/me", {
          method: "PATCH",
          headers: {
            Cookie: otherCookie,
            Origin: app.origin,
            "X-CSRF-Token": token,
            "Content-Type": "application/json",
          },
          body: "{}",
        })
      ).status,
      403,
    );
    await a("/auth/login", "POST", account);
    assert.notEqual((await a("/auth/csrf")).body.token, token);
    const previous = (await a("/auth/csrf")).body.token;
    assert.equal(
      (
        await a("/users/me/password", "PUT", {
          currentPassword: account.password,
          newPassword: "new-password-example",
        })
      ).status,
      200,
    );
    assert.notEqual((await a("/auth/csrf")).body.token, previous);
    assert.equal(
      (
        await a(
          "/users/me",
          "PATCH",
          { theme: "dark" },
          { "X-CSRF-Token": previous },
        )
      ).status,
      403,
    );
    assert.equal(
      (await a("/users/me", "PATCH", { theme: "dark" })).status,
      200,
    );
    assert.equal(
      (
        await fetch(app.origin + "/api/users/me", {
          headers: { Cookie: cookie },
        })
      ).status,
      401,
    );
  } finally {
    await app.close();
  }
});
test("Express body limits, JSON errors and shared Zod field errors retain HTTP semantics", async () => {
  const app = await start();
  try {
    const a = app.client();
    const user = await a("/auth/register", "POST", account);
    const cookie = user.headers.get("set-cookie").split(";")[0];
    const token = (await a("/auth/csrf")).body.token;
    const send = (body, type = "application/json") =>
      fetch(app.origin + "/api/semesters", {
        method: "POST",
        headers: {
          Origin: app.origin,
          Cookie: cookie,
          "X-CSRF-Token": token,
          "Content-Type": type,
        },
        body,
      });
    assert.equal((await send("{")).status, 400);
    assert.equal((await send("{}", "text/plain")).status, 415);
    assert.equal(
      (await send(JSON.stringify({ name: "x".repeat(100000) }))).status,
      413,
    );
    const invalid = await a("/semesters", "POST", { name: 123 });
    assert.equal(invalid.status, 400);
    assert.ok(invalid.body.fieldErrors.name);
    assert.equal((await a("/subjects?semesterId=abc")).status, 400);
    assert.equal((await a("/ready")).status, 200);
  } finally {
    await app.close();
  }
});
test("concurrent planning writes preserve one current semester and checklist progress atomically", async () => {
  const app = await start();
  try {
    const a = app.client();
    await a("/auth/register", "POST", account);
    const data = {
      start: localDay(),
      end: shiftDay(localDay(), 20),
      state: "current",
    };
    const results = await Promise.all([
      a("/semesters", "POST", { ...data, name: "One" }),
      a("/semesters", "POST", { ...data, name: "Two" }),
    ]);
    assert.ok(results.every((r) => r.status === 201));
    const semesters = (await a("/semesters")).body;
    assert.equal(semesters.filter((s) => s.state === "current").length, 1);
    const course = (
      await a("/subjects", "POST", {
        semesterId: semesters.find((s) => s.state === "current").id,
        name: "Test",
        code: "SEC",
      })
    ).body;
    const task = (
      await a("/deadlines", "POST", {
        subjectId: course.id,
        title: "Race",
        dueAt: localDay() + "T23:59",
      })
    ).body;
    const races = await Promise.all([
      a(`/deadlines/${task.id}/checklist`, "PUT", {
        checklist: [{ text: "Step", done: false }],
      }),
      a(`/deadlines/${task.id}/status`, "PATCH", { status: "completed" }),
    ]);
    assert.ok(races.some(r => r.status === 200));
    assert.ok(races.every(r => [200, 409].includes(r.status)));
    const final = (await a("/deadlines/" + task.id)).body;
    if (final.checklist.length) assert.equal(
      final.progress,
      Math.round(
        (100 * final.checklist.filter((s) => s.done).length) /
          final.checklist.length,
      ),
    );
    assert.equal(final.progress === 100, final.completedAt !== null);
  } finally {
    await app.close();
  }
});
test("successful logins do not consume the failed-login budget", async () => {
  const app = await start();
  try {
    const a = app.client();
    await a("/auth/register", "POST", account);
    for (let i = 0; i < 22; i++)
      assert.equal((await a("/auth/login", "POST", account)).status, 200);
    for (let i = 0; i < 20; i++)
      assert.equal(
        (
          await a("/auth/login", "POST", {
            ...account,
            password: "wrong-password",
          })
        ).status,
        401,
      );
    assert.equal(
      (
        await a("/auth/login", "POST", {
          ...account,
          password: "wrong-password",
        })
      ).status,
      429,
    );
  } finally {
    await app.close();
  }
});
