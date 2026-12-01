import { openDatabase, migrateDatabase } from "../src/storage.js";
import { config } from "../src/config.js";
const db = openDatabase(config().DATABASE_URL);
try {
  await migrateDatabase(db);
  console.log("PostgreSQL migrations applied.");
} finally {
  await db.close();
}
