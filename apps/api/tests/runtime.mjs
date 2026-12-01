const suffix = process.env.UNIPLAN_TEST_BUILD === "1" ? "js" : "ts";
const directory =
  process.env.UNIPLAN_TEST_BUILD === "1" ? "../dist/" : "../src/";
export const { createApp } = await import(directory + "app." + suffix);
export const { createPlanner } = await import(directory + "planner." + suffix);
export const { statistics } = await import(directory + "reports." + suffix);
export const { localDay, openDatabase, shiftDay, migrateDatabase } =
  await import(directory + "storage." + suffix);
