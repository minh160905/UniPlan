import assert from "node:assert/strict";
import { once } from "node:events";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createApp } from "../dist/app.js";
import { openDatabase, migrateDatabase } from "../dist/storage.js";
import { testDatabase } from "../tests/database.mjs";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const tests = readdirSync(new URL("../tests/", import.meta.url))
  .filter((name) => name.endsWith(".test.mjs"))
  .map((name) => "tests/" + name);
const result = spawnSync(
  process.execPath,
  ["--import", "tsx", "--test", ...tests],
  {
    cwd,
    stdio: "inherit",
    env: { ...process.env, UNIPLAN_TEST_BUILD: "1" },
  },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

// Verify paths/assets from the workspace cwd, as used by npm start.
const target = await testDatabase();
const database = openDatabase(target.url);
await migrateDatabase(database);
const server = createApp({ database });
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const response = await fetch(origin + "/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /UniPlan/);
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^" ]+)"/g)].map(
    (match) => match[1],
  );
  assert.ok(assets.some((path) => path.endsWith(".js")));
  assert.ok(assets.some((path) => path.endsWith(".css")));
  for (const path of assets) {
    const asset = await fetch(origin + path);
    assert.equal(asset.status, 200, path);
    assert.ok((await asset.arrayBuffer()).byteLength > 0, path);
  }
  console.log("Built API served frontend HTML, JS and CSS successfully.");
} finally {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await database.close();
  await target.dispose();
}
