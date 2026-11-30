import { resolve } from 'node:path';
import { createApp } from './app.mjs';

const host = process.env.UNIPLAN_HOST || '127.0.0.1';
const port = Number(process.env.UNIPLAN_PORT || 3000);
const server = createApp({
  database: process.env.UNIPLAN_DATABASE ? resolve(process.env.UNIPLAN_DATABASE) : undefined,
  secureCookie: process.env.UNIPLAN_SECURE_COOKIE === '1',
});
server.listen(port, host, () => console.log(`UniPlan đang chạy tại http://${host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
