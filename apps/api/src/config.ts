import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
export const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));
const file = fileURLToPath(new URL("../../../.env.local", import.meta.url));
if (existsSync(file)) process.loadEnvFile(file);
export function config() {
  return z
    .object({
      DATABASE_URL: z.url().refine((s) => /^postgres(ql)?:/.test(s)),
      UNIPLAN_PORT: z.coerce.number().int().min(0).max(65535).default(3000),
      UNIPLAN_HOST: z.string().default("127.0.0.1"),
      UNIPLAN_SECURE_COOKIE: z.enum(["0", "1"]).default("0"),
      APP_ORIGINS: z.string().default(""),
      TRUST_PROXY: z.enum(["false", "loopback"]).default("false"),
      APP_PUBLIC_URL: z.string().default(''),
      RESEND_API_KEY: z.string().default(''),
      MAIL_FROM: z.string().default(''),
      OLLAMA_URL: z.url().default('http://127.0.0.1:11434'),
      OLLAMA_MODEL: z.string().min(1).default('qwen3.6:27b'),
      GOOGLE_CLIENT_ID: z.string().default("").refine(value => value === "" || /^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(value), "Google Web Client ID không hợp lệ"),
    })
    .parse(process.env);
}
