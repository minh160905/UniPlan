import { defineConfig } from "vite";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const env = fileURLToPath(new URL("../../.env.local", import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

// Keep the existing JSX transform during the workspace move; UI migration is separate.
const proxy = {
  "/api": { target: "http://127.0.0.1:" + (process.env.UNIPLAN_PORT || 3000) },
};
export default defineConfig({
  server: { strictPort: true, proxy },
  preview: { strictPort: true, proxy },
});
