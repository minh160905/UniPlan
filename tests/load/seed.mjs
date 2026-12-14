import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";

const origin = "http://127.0.0.1:18080";
const output = new URL("../../data/load-benchmark/", import.meta.url);
const dueAt = new Date(Date.now() + 2 * 86400000).toISOString();

async function request(path, status, { body, cookie, csrf } = {}) {
  const response = await fetch(origin + "/api" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Origin: origin,
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...(cookie && { Cookie: cookie }),
      ...(csrf && { "X-CSRF-Token": csrf }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  assert.equal(response.status, status, path);
  return response;
}

async function seedAccount() {
  const registration = await request("/auth/register", 201, {
    body: {
      name: "UniPlan benchmark",
      email: `load-${randomUUID()}@example.test`,
      password: randomUUID(),
    },
  });
  const cookie = registration.headers.get("set-cookie").split(";")[0];
  const auth = { cookie, csrf: (await (await request("/auth/csrf", 200, { cookie })).json()).token };
  await request("/imports/demo", 201, { ...auth, body: {} });
  const semesters = await (await request("/semesters", 200, auth)).json();
  const semester = semesters.find(({ state }) => state === "current");
  assert(semester, "Sample data should have an active semester");
  const query = "?semesterId=" + semester.id;
  const subjects = await (await request("/subjects" + query, 200, auth)).json();
  assert(subjects.length, "Sample data should have subjects");
  return { ...auth, query, subjectId: String(subjects[0].id) };
}

await request("/ready", 200);
const accounts = [];
for (let index = 0; index < 50; index++) {
  accounts.push(await seedAccount());
}
await mkdir(output, { recursive: true });
await writeFile(new URL("fixture.json", output), JSON.stringify({ accounts, dueAt }), { mode: 0o600 });
console.log(`Prepared ${accounts.length} sample accounts at ${origin}.`);
