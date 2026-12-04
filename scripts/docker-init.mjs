import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const file = '.env.docker.local';
if (!existsSync(file)) {
  writeFileSync(file, `POSTGRES_ADMIN_PASSWORD=${randomBytes(24).toString('hex')}\nPOSTGRES_APP_PASSWORD=${randomBytes(24).toString('hex')}\nHTTP_PORT=8080\nHTTPS_PORT=8443\n`, { mode: 0o600 });
  console.log('Created ignored Docker configuration with random local passwords.');
} else console.log('Existing Docker configuration kept.');
