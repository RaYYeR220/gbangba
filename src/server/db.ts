import "server-only";
import postgres from "postgres";

declare global {
  var __gbSql: ReturnType<typeof postgres> | undefined;
}

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, {
    prepare: false, // transaction pooler
    max: 3,
    idle_timeout: 20,
    connect_timeout: 15,
    connection: { search_path: "gb,public" },
  });
}

export function db() {
  if (!globalThis.__gbSql) globalThis.__gbSql = connect();
  return globalThis.__gbSql;
}
