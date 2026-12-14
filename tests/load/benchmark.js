import { check, sleep } from "k6";
import exec from "k6/execution";
import http from "k6/http";
import { Trend } from "k6/metrics";

const origin = "http://127.0.0.1:18080";
const fixture = JSON.parse(open("../../data/load-benchmark/fixture.json"));
const workload = __ENV.WORKLOAD || "read";
if (!["read", "calendar", "write", "shared"].includes(workload)) throw new Error("Unknown workload");
const from = new Date(Date.parse(fixture.dueAt) - 7 * 86400000).toISOString().slice(0, 10);
const to = new Date(Date.parse(fixture.dueAt) + 7 * 86400000).toISOString().slice(0, 10);
const endpointDuration = {
  "/deadlines": new Trend("read_deadlines_ms", true),
  "/calendar": new Trend("read_calendar_ms", true),
  "/statistics/overview": new Trend("read_statistics_ms", true),
  "POST /deadlines": new Trend("create_deadline_ms", true),
  "PATCH /deadlines/:id/status": new Trend("complete_deadline_ms", true),
};

export const options = {
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
  },
};

function request(method, path, endpoint, auth, body, headers = {}) {
  const response = http.request(method, origin + "/api" + path, body, {
    headers: {
      Origin: origin,
      Cookie: auth.cookie,
      "X-CSRF-Token": auth.csrf,
      "Content-Type": "application/json",
      ...headers,
    },
    tags: { name: endpoint },
  });
  const metric = method === "GET" ? endpoint : method + " " + endpoint;
  endpointDuration[metric].add(response.timings.duration);
  return response;
}

export default function () {
  const account = fixture.accounts[workload === "shared" ? 0 : exec.vu.idInTest - 1];
  if (!account) throw new Error("The fixture has at most 50 accounts");
  if (workload === "read" || workload === "calendar") {
    const endpoints = workload === "calendar" ? ["/calendar"] : ["/deadlines", "/calendar", "/statistics/overview"];
    for (const endpoint of endpoints) {
      const query = endpoint === "/calendar" ? `${account.query}&from=${from}&to=${to}` : account.query;
      const response = request("GET", endpoint + query, endpoint, account, null);
      check(response, { [endpoint + " returns 200"]: (result) => result.status === 200 });
    }
  } else {
    const response = request("POST", "/deadlines", "/deadlines", account, JSON.stringify({
      subjectId: account.subjectId,
      title: "Benchmark deadline",
      dueAt: fixture.dueAt,
    }));
    if (check(response, { "deadline created": (result) => result.status === 201 })) {
      const { id, version } = response.json();
      const updated = request("PATCH", `/deadlines/${id}/status`, "/deadlines/:id/status", account,
        JSON.stringify({ status: "completed" }), { "X-Record-Version": String(version) });
      check(updated, { "deadline completed": (result) => result.status === 200 });
    }
  }
  sleep(1);
}
