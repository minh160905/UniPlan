import assert from "node:assert/strict";
import { test, beforeEach, afterEach, vi } from "vitest";
import { QueryObserver } from "@tanstack/react-query";
import {
  createQueryClient,
  resourceKey,
  refreshAfterMutation,
  clearPrivateCache,
  sessionKey,
  performUserMutation,
} from "../src/lib/query-cache.ts";
import { clearSessionToken, sessionRevision, RequestError } from "../src/client.ts";
import { legacyDestination, safeReturnPath } from "../src/lib/routes.ts";

test("query keys isolate accounts, semesters, filters and detail records, independent of parameter order", () => {
  assert.deepEqual(
    resourceKey(1, "/deadlines?priority=high&semesterId=2"),
    resourceKey(1, "/deadlines?semesterId=2&priority=high"),
  );
  const keys = [
    resourceKey(1, "/deadlines?semesterId=1"),
    resourceKey(2, "/deadlines?semesterId=1"),
    resourceKey(1, "/deadlines?semesterId=2"),
    resourceKey(1, "/deadlines?semesterId=1&priority=high"),
    resourceKey(1, "/deadlines/1"),
  ];
  assert.equal(
    new Set(keys.map((key) => JSON.stringify(key))).size,
    keys.length,
  );
});

test('version conflicts keep the original error, transmit the draft version and refresh only the current user', async () => {
  const client = createQueryClient();
  client.setQueryData(sessionKey, { id: 1 });
  client.setQueryData(resourceKey(2, '/deadlines/1'), { version: 1 });
  let reads = 0;
  const observer = new QueryObserver(client, { queryKey: resourceKey(1, '/deadlines/1'), queryFn: async () => ({ version: ++reads }) });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await observer.refetch(); const before = reads;
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (path, options) => {
      if (String(path).endsWith('/auth/csrf')) return Response.json({ token: 'a'.repeat(64) });
      assert.equal((options?.headers as Record<string, string>)['X-Record-Version'], '1');
      return Response.json({ code: 'RECORD_CONFLICT', message: 'Changed elsewhere' }, { status: 409 });
    });
    await assert.rejects(performUserMutation(client, 1, sessionRevision(), '/deadlines/1', { method: 'PATCH', version: 1, data: { title: 'Draft' } }), (error: unknown) => error instanceof RequestError && error.code === 'RECORD_CONFLICT');
    assert.equal(reads, before + 1);
    assert.equal(client.getQueryState(resourceKey(2, '/deadlines/1'))?.isInvalidated, false);
    fetcher.mockRestore();
  } finally { unsubscribe(); client.clear(); }
});

test("deadline writes invalidate its lists/detail, counts, statistics, calendar and reminders only for the actor", async () => {
  const client = createQueryClient();
  try {
    const affected = [
      "/deadlines?semesterId=1",
      "/deadlines?semesterId=2&priority=high",
      "/deadlines/3",
      "/semesters",
      "/statistics/overview?semesterId=1",
      "/calendar?from=2026-12-01&to=2026-12-31",
      "/notifications",
    ];
    const unchanged = ["/subjects", "/imports", "/events"];
    for (const user of [1, 2])
      for (const path of [...affected, ...unchanged])
        client.setQueryData(resourceKey(user, path), { cached: true });
    await refreshAfterMutation(client, 1, "/deadlines/3/checklist");
    for (const path of affected)
      assert.equal(
        client.getQueryState(resourceKey(1, path))?.isInvalidated,
        true,
        path,
      );
    for (const path of unchanged)
      assert.equal(
        client.getQueryState(resourceKey(1, path))?.isInvalidated,
        false,
        path,
      );
    for (const path of affected)
      assert.equal(
        client.getQueryState(resourceKey(2, path))?.isInvalidated,
        false,
        "Other user: " + path,
      );
  } finally {
    client.clear();
  }
});

test("active queries refetch after an event write without refetching deadline statistics", async () => {
  const client = createQueryClient();
  const calendar = resourceKey(1, "/calendar?semesterId=1");
  let count = 0;
  const observer = new QueryObserver(client, {
    queryKey: calendar,
    queryFn: async () => ++count,
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await observer.refetch();
    const before = count;
    client.setQueryData(resourceKey(1, "/statistics/overview"), { total: 3 });
    await refreshAfterMutation(client, 1, "/events/1");
    assert.equal(count, before + 1);
    assert.equal(client.getQueryData(calendar), count);
    assert.equal(
      client.getQueryState(resourceKey(1, "/statistics/overview"))
        ?.isInvalidated,
      false,
    );
  } finally {
    unsubscribe();
    client.clear();
  }
});

test("logout cancels in-flight private queries and removes previous-account caches", async () => {
  const client = createQueryClient();
  let cancelled = false;
  client.setQueryData(sessionKey, { id: 1 });
  const key = resourceKey(1, "/deadlines");
  const request = client.fetchQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          cancelled = true;
          reject(new DOMException("Cancelled", "AbortError"));
        });
      }),
  });
  const settled = request.catch(() => null);
  await clearPrivateCache(client);
  await settled;
  assert.equal(cancelled, true);
  assert.equal(
    client.getQueryCache().findAll({ queryKey: ["user"] }).length,
    0,
  );
  client.setQueryData(resourceKey(2, "/deadlines"), [{ id: 20 }]);
  assert.equal(client.getQueryData(key), undefined);
  assert.deepEqual(client.getQueryData(resourceKey(2, "/deadlines")), [
    { id: 20 },
  ]);
  client.clear();
});

test("legacy links migrate once and login redirects reject external or auth destinations", () => {
  assert.equal(
    legacyDestination("#/deadlines/12?semesterId=3"),
    "/deadlines/12?semesterId=3",
  );
  assert.equal(legacyDestination("#section"), null);
  assert.equal(
    safeReturnPath("/deadlines?priority=high"),
    "/deadlines?priority=high",
  );
  for (const value of [
    "https://example.test",
    "//example.test",
    "/\\example.test",
    "/login",
    "/register?from=x",
    null,
  ])
    assert.equal(safeReturnPath(value), "/dashboard");
});

test("queued writes from an old login cannot run with the next account or a new session of the same account", async (t) => {
  const client = createQueryClient();
  let writes = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation( async () => {
    writes++;
    return Response.json({});
  });
  const revision = sessionRevision();
  client.setQueryData(sessionKey, { id: 2 });
  await assert.rejects(
    performUserMutation(client, 1, revision, "/deadlines/1/status", {
      method: "PATCH",
      data: { status: "completed" },
    }),
    { name: "AbortError" },
  );
  client.setQueryData(sessionKey, { id: 1 });
  clearSessionToken();
  await assert.rejects(
    performUserMutation(client, 1, revision, "/deadlines/1/status", {
      method: "PATCH",
      data: { status: "completed" },
    }),
    { name: "AbortError" },
  );
  assert.equal(writes, 0);
  client.clear();
});

afterEach(() => vi.restoreAllMocks());
