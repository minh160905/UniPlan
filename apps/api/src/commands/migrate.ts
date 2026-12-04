import { openDatabase, migrateDatabase } from '../storage.js';
import { config } from '../config.js';
const database = openDatabase(config().DATABASE_URL);
try {
  await migrateDatabase(database);
  console.log('PostgreSQL migrations applied.');
} finally { await database.close(); }
