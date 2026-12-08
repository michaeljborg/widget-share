import postgres from "postgres";

let sql;

// One small connection pool per serverless instance. SSL comes from the
// connection string (Neon's includes ?sslmode=require).
export function getSql() {
  if (!sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    sql = postgres(url, { max: 1, idle_timeout: 20, onnotice: () => {} });
  }
  return sql;
}

export async function closeSql() {
  if (sql) {
    await sql.end({ timeout: 5 });
    sql = undefined;
  }
}
