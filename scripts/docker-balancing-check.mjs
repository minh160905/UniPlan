import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { request } from "@playwright/test";

const origin = "http://127.0.0.1:18081";
const directory = "data/load-balancing";
const envFile = directory + "/compose.env";
mkdirSync(directory, { recursive: true });
try {
  const credentials = ["POSTGRES_ADMIN_PASSWORD", "POSTGRES_APP_PASSWORD"]
    .map((key) => key + "=" + randomBytes(24).toString("hex"))
    .join("\n");
  writeFileSync(envFile, credentials + "\nHTTP_PORT=18081\n", { flag: "wx", mode: 0o600 });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}

const composeEnv = { ...process.env, HTTP_PORT: "18081", GOOGLE_CLIENT_ID: "", RESEND_API_KEY: "" };
delete composeEnv.POSTGRES_ADMIN_PASSWORD;
delete composeEnv.POSTGRES_APP_PASSWORD;
function compose(...args) {
  execFileSync("docker", [
    "compose", "--project-name", "uniplan-balancing", "--env-file", envFile,
    "-f", "compose.yaml", "-f", "compose.load-balancing.yaml", ...args,
  ], { env: composeEnv, stdio: "inherit", windowsHide: true });
}

compose("up", "-d", "--build", "--wait");
const client = await request.newContext({ baseURL: origin, timeout: 6000 });
const names = ["api:3000", "api-replica:3000"];
const upstream = (response) => response.headers()["x-uniplan-upstream"];
let csrf;
async function api(path, { method = "GET", data, status = 200 } = {}) {
  const response = await client.fetch("/api" + path, {
    method, data, headers: { Origin: origin, ...(method !== "GET" && csrf && { "X-CSRF-Token": csrf }) },
  });
  assert.equal(response.status(), status, method + " " + path);
  return response;
}
async function distribution(path, count, profileId) {
  const counts = Object.fromEntries(names.map((name) => [name, 0]));
  for (let i = 0; i < count; i++) {
    const response = await api(path);
    const name = upstream(response);
    assert(names.includes(name), "Caddy response must identify the upstream");
    if (profileId !== undefined) assert.equal((await response.json()).id, profileId);
    counts[name]++;
  }
  return counts;
}
const twoReady = (counts) => names.every((name) => counts[name] > 0);
let stopped;
let restartRequired = false;
try {
  assert.equal((await client.get("/")).status(), 200);
  assert.equal((await client.get("/subjects")).status(), 200);
  const registration = await api("/auth/register", {
    method: "POST", status: 201,
    data: { name: "Load balancing demo", email: `balancing-${randomUUID()}@example.test`, password: randomUUID() },
  });
  const creator = upstream(registration);
  assert(names.includes(creator));
  const profile = await registration.json();
  csrf = (await (await api("/auth/csrf")).json()).token;
  assert.match(csrf, /^[a-f0-9]{64}$/);

  const before = await distribution("/users/me", 12, profile.id);
  assert.deepEqual(Object.values(before), [6, 6]);
  const day = (offset) => new Date(Date.now() + 25200000 + offset * 86400000).toISOString().slice(0, 10);
  const semester = await (await api("/semesters", {
    method: "POST", status: 201, data: { name: "Failover", start: day(0), end: day(10), state: "current" },
  })).json();
  const subject = await (await api("/subjects", {
    method: "POST", status: 201, data: { semesterId: semester.id, name: "Failover", code: "LB" },
  })).json();

  // Stop the very replica that issued the cookie. Neither the browser session nor the proxy is restarted.
  stopped = creator.split(":")[0];
  restartRequired = true;
  compose("stop", stopped);
  const survivor = names.find((name) => name !== creator);
  const during = await distribution("/users/me", 12, profile.id);
  assert.equal(during[creator], 0);
  assert.equal(during[survivor], 12);
  const write = await api("/deadlines", {
    method: "POST", status: 201,
    data: { subjectId: subject.id, title: "Saved during failover", dueAt: day(1) + "T23:59" },
  });
  assert.equal(upstream(write), survivor);
  const deadline = await write.json();

  compose("start", stopped);
  restartRequired = false;
  let after;
  for (let attempt = 0; attempt < 12; attempt++) {
    after = await distribution("/users/me", 12, profile.id);
    if (twoReady(after)) break;
    await wait(1000);
  }
  assert(twoReady(after), "Both replicas must return after recovery");
  const readers = new Set();
  for (let i = 0; i < 6; i++) {
    const response = await api("/deadlines/" + deadline.id);
    assert.equal((await response.json()).title, deadline.title);
    readers.add(upstream(response));
  }
  assert.deepEqual([...readers].sort(), [...names].sort());
  const report = { origin, before, stopped, during, after, sameSession: true, savedDuringFailover: true, readFromBothAfterRestart: true };
  writeFileSync(directory + "/verification.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
} finally {
  try {
    if (restartRequired) compose("start", stopped);
  } finally {
    await client.dispose();
  }
}
