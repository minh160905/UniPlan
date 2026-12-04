import { defineConfig } from "vite";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";

const env = fileURLToPath(new URL("../../.env.local", import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

const proxy = {
  "/api": { target: "http://127.0.0.1:" + (process.env.UNIPLAN_PORT || 3000) },
};
export default defineConfig({
  plugins: [tailwindcss()],
  server: { strictPort: true, proxy },
  preview: { strictPort: true, proxy },
});
