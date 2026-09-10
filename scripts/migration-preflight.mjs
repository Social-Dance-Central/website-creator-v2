import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

const url = new URL(process.env.DATABASE_URL ?? "");
const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || "5432",
  PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: url.pathname.slice(1), PGSSLMODE: url.searchParams.get("sslmode") ?? "prefer" };
const sql = `SELECT coalesce(json_agg(version ORDER BY version),'[]'::json) FROM supabase_migrations.schema_migrations`;
const result = spawnSync("psql", ["-XAt", "-v", "ON_ERROR_STOP=1", "-c", sql], { env, encoding: "utf8" });
if (result.status !== 0) throw new Error("Could not read migration history; verify database connectivity and privileges");
const applied = JSON.parse(result.stdout.trim());
const files = readdirSync("supabase/migrations").filter(name => /^\d+_.+\.sql$/.test(name)).sort();
const migrations = Object.fromEntries(files.map(name => [name.split("_")[0], {
  file: name, sha256: createHash("sha256").update(readFileSync(`supabase/migrations/${name}`)).digest("hex"),
}]));
if (Object.keys(migrations).length !== files.length) throw new Error("Duplicate migration versions in repository");
const unknown = applied.filter(version => !migrations[version]);
if (unknown.length) throw new Error(`Database migrations absent from checkout: ${unknown.join(", ")}`);
const baselineFile = process.env.MIGRATION_BASELINE;
if (baselineFile) {
  const baseline = JSON.parse(readFileSync(baselineFile, "utf8"));
  for (const [version, migration] of Object.entries(baseline.migrations)) {
    if (!applied.includes(version) || migrations[version]?.sha256 !== migration.sha256) throw new Error(`Migration history/checksum drift: ${version}`);
  }
} else console.log("No previous release checksum baseline supplied; historical content drift is unverified.");
const pending = Object.keys(migrations).filter(version => !applied.includes(version));
console.log(`Applied: ${applied.length}; pending: ${pending.length}`);
for (const version of pending) console.log(migrations[version].file);
const output = process.argv[2];
if (output) writeFileSync(output, JSON.stringify({ createdAt: new Date().toISOString(),
  migrations: Object.fromEntries(applied.map(version => [version, migrations[version]])), pending }, null, 2));
