import { createApp } from "./app.js";
import { openDatabase } from "./storage.js";
import { config } from "./config.js";
import { resendAccountMail } from './account-email.js';
const env = config();
const accountMail = env.RESEND_API_KEY ? resendAccountMail(env.APP_PUBLIC_URL, env.RESEND_API_KEY, env.MAIL_FROM) : undefined;
if (accountMail && !env.MAIL_FROM) throw Error('MAIL_FROM is required when email delivery is enabled.');
const db = openDatabase(env.DATABASE_URL);
await db.get("SELECT 1");
const server = createApp({
  database: db,
  secureCookie: env.UNIPLAN_SECURE_COOKIE === "1",
  origins: env.APP_ORIGINS.split(",").filter(Boolean),
  trustProxy: env.TRUST_PROXY === "loopback" ? "loopback" : false,
  googleClientId: env.GOOGLE_CLIENT_ID,
  accountMail,
  assistant: { ollamaUrl: env.OLLAMA_URL, model: env.OLLAMA_MODEL },
});
server.listen(env.UNIPLAN_PORT, env.UNIPLAN_HOST, () =>
  console.log(
    `UniPlan PostgreSQL đang chạy tại http://${env.UNIPLAN_HOST}:${env.UNIPLAN_PORT}`,
  ),
);
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    if (stopping) return;
    stopping = true;
    const timer = setTimeout(() => process.exit(1), 10000);
    timer.unref();
    server.close(() => {
      void db.close().then(() => {
        clearTimeout(timer);
      });
    });
  });
