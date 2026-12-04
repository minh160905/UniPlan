import assert from "node:assert/strict";
import { test, beforeEach, afterEach, vi } from "vitest";
import type { Profile } from "@uniplan/contracts";
import {
  api,
  clearSessionToken,
  errorMessage,
  param,
  RequestError,
  shiftDate,
  today,
} from "../src/client.ts";
const token = "a".repeat(64);
beforeEach(() => clearSessionToken());

test("API sends same-origin credentials, JSON and cancellation signal without changing DTOs", async (t) => {
  const abort = new AbortController();
  const profile: Profile = {
    id: 1,
    name: "Test",
    email: "test@example.test",
    program: "",
    theme: "light",
    reminderDays: 3,
    notificationsEnabled: true,
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async (input: RequestInfo | URL, options?: RequestInit) => {
      if (input === "/api/auth/csrf") return Response.json({ token });
      assert.equal(input, "/api/users/me");
      assert.equal(options?.credentials, "same-origin");
      assert.equal(options.method, "PATCH");
      assert.equal(options.signal, abort.signal);
      assert.deepEqual(options.headers, {
        "Content-Type": "application/json",
        "X-CSRF-Token": token,
      });
      assert.deepEqual(JSON.parse(String(options.body)), { theme: "light" });
      return Response.json(profile);
    },
  );
  assert.deepEqual(
    await api<Profile>("/users/me", {
      method: "PATCH",
      data: { theme: "light" },
      signal: abort.signal,
    }),
    profile,
  );
});

test("API accepts empty 204 and preserves server validation/auth errors", async (t) => {
  const mocked = vi.spyOn(globalThis, "fetch").mockImplementation(
    async (input: RequestInfo | URL) =>
      input === "/api/auth/csrf"
        ? Response.json({ token })
        : new Response(null, { status: 204 }),
  );
  assert.equal(await api("/auth/logout", { method: "POST" }), undefined);
  mocked.mockImplementation(async () =>
    Response.json(
      { message: "Email hoặc mật khẩu không đúng." },
      { status: 401 },
    ),
  );
  await assert.rejects(
    api("/auth/login", { method: "POST", data: {} }),
    (error: unknown) => {
      assert.ok(error instanceof RequestError);
      assert.equal(error.status, 401);
      assert.equal(error.message, "Email hoặc mật khẩu không đúng.");
      return true;
    },
  );
  mocked.mockImplementation(
    async () =>
      new Response("Upstream unavailable", {
        status: 503,
        headers: { "Content-Type": "text/html" },
      }),
  );
  await assert.rejects(api("/semesters"), (error: unknown) => {
    assert.ok(error instanceof RequestError);
    assert.equal(error.status, 503);
    assert.equal(error.message, "Máy chủ UniPlan chưa sẵn sàng.");
    return true;
  });
});

test("API distinguishes cancellation from connection failure and normalizes unknown errors", async (t) => {
  const cancelled = new DOMException("Cancelled", "AbortError");
  const mocked = vi.spyOn(globalThis, "fetch").mockImplementation( async () => {
    throw cancelled;
  });
  await assert.rejects(
    api("/deadlines"),
    (error: unknown) => error === cancelled,
  );
  mocked.mockImplementation(async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(api("/deadlines"), (error: unknown) => {
    assert.ok(error instanceof RequestError);
    assert.equal(error.status, 0);
    assert.equal(error.message, "Không kết nối được với máy chủ UniPlan.");
    return true;
  });
  assert.equal(
    errorMessage(new Error("Validation failed")),
    "Validation failed",
  );
  assert.equal(typeof errorMessage(null), "string");
});

test("filters retain false/zero and Vietnam dates cross UTC midnight and month boundaries", (t) => {
  assert.equal(
    param("/deadlines", {
      semesterId: 0,
      enabled: false,
      search: "",
      from: null,
      to: undefined,
    }),
    "/deadlines?semesterId=0&enabled=false",
  );
  vi.spyOn(Date, "now").mockImplementation( () => Date.parse("2026-12-31T17:00:00Z"));
  assert.equal(today(), "2027-01-01");
  assert.equal(shiftDate("2027-01-01", -1), "2026-12-31");
  assert.equal(shiftDate("2028-02-28", 1), "2028-02-29");
});

test("concurrent writes share CSRF bootstrap and login invalidates the cached token", async (t) => {
  let bootstraps = 0;
  const headers: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async (input: RequestInfo | URL, options?: RequestInit) => {
      if (input === "/api/auth/csrf") {
        bootstraps++;
        return Response.json({
          token: (bootstraps === 1 ? "a" : "b").repeat(64),
        });
      }
      if (input !== "/api/auth/login")
        headers.push(
          (options?.headers as Record<string, string>)["X-CSRF-Token"],
        );
      return Response.json({ ok: true });
    },
  );
  await Promise.all([
    api("/users/me", { method: "PATCH", data: {} }),
    api("/users/me", { method: "PATCH", data: {} }),
  ]);
  assert.equal(bootstraps, 1);
  await api("/auth/login", { method: "POST", data: {} });
  await api("/users/me", { method: "PATCH", data: {} });
  assert.equal(bootstraps, 2);
  assert.deepEqual(headers, ["a".repeat(64), "a".repeat(64), "b".repeat(64)]);
});

test("an old CSRF response cannot authorize a write after the session changes", async (t) => {
  let finish: ((response: Response) => void) | undefined;
  let writes = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation( async (input: RequestInfo | URL) => {
    if (input === "/api/auth/csrf")
      return new Promise<Response>((resolve) => {
        finish = resolve;
      });
    writes++;
    return Response.json({ ok: true });
  });
  const request = api("/users/me", { method: "PATCH", data: {} });
  const assertion = assert.rejects(
    request,
    (error: unknown) => error instanceof Error && error.name === "AbortError",
  );
  clearSessionToken();
  assert.ok(finish);
  finish(Response.json({ token }));
  await assertion;
  assert.equal(writes, 0);
});

test("successful responses from an old session are discarded even while JSON is decoding", async (t) => {
  let finish!: (value: unknown) => void;
  let started!: () => void;
  const decoding = new Promise<void>((resolve) => {
    started = resolve;
  });
  vi.spyOn(globalThis, "fetch").mockImplementation( async () => {
    const response = Response.json({});
    response.json = () => {
      started();
      return new Promise((resolve) => {
        finish = resolve;
      });
    };
    return response;
  });
  const result = api("/deadlines");
  const assertion = assert.rejects(
    result,
    (error: unknown) => error instanceof Error && error.name === "AbortError",
  );
  await decoding;
  clearSessionToken();
  finish([{ id: 1, title: "Previous account" }]);
  await assertion;
});

test("server field errors are preserved for RHF and malformed fields are ignored", async (t) => {
  vi.spyOn(globalThis, "fetch").mockImplementation( async () =>
    Response.json(
      {
        message: "Invalid",
        fieldErrors: { email: ["Email invalid"], ignored: [123] },
      },
      { status: 400 },
    ),
  );
  await assert.rejects(
    api("/auth/login", { method: "POST", data: {} }),
    (error: unknown) => {
      assert.ok(error instanceof RequestError);
      assert.deepEqual(error.fieldErrors, { email: ["Email invalid"] });
      return true;
    },
  );
});

afterEach(() => vi.restoreAllMocks());
