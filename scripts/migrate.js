// Creates the tables. Usage: npm run db:migrate
import { readFile } from "node:fs/promises";
import { closeSql, getSql } from "../lib/db.js";

const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
try {
  await getSql().unsafe(schema);
  console.log("Database schema is up to date.");
} finally {
  await closeSql();
}
