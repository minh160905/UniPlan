import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const api = URL.parse(process.env.VERCEL_API_ORIGIN ?? "");
if (!api || api.protocol !== "https:" || ![api.origin, api.origin + "/"].includes(process.env.VERCEL_API_ORIGIN)) {
  throw new Error("VERCEL_API_ORIGIN must be the HTTPS origin of the UniPlan API.");
}

const web = new URL("../apps/web/", import.meta.url);
const output = new URL("../.vercel/output/", import.meta.url);
await build({
  root: fileURLToPath(web),
  build: {
    outDir: fileURLToPath(new URL("static/", output)),
    emptyOutDir: true,
  },
});

const config = {
  version: 3,
  routes: [
    { src: "^(/api(?:/.*)?)$", dest: api.origin + "$1" },
    {
      src: "^/.*$",
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
      },
      continue: true,
    },
    { handle: "filesystem" },
    { src: "^/(?:assets/.*|.*\\.[^/]+)$", status: 404 },
    { src: "^/.*$", dest: "/index.html" },
  ],
};
await writeFile(new URL("config.json", output), JSON.stringify(config, null, 2) + "\n");
