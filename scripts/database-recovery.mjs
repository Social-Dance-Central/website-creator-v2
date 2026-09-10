/** Database snapshots and isolated restore verification. Never resets the app database. */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync, createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";

const [command, argument] = process.argv.slice(2);
const connection = new URL(process.env.BACKUP_DATABASE_URL ?? process.env.DATABASE_URL ?? "");
const pgEnv = { ...process.env, PGHOST: connection.hostname, PGPORT: connection.port || "5432",
  PGUSER: decodeURIComponent(connection.username), PGPASSWORD: decodeURIComponent(connection.password),
  PGDATABASE: connection.pathname.slice(1), PGSSLMODE: connection.searchParams.get("sslmode") ?? "prefer" };
function run(binary, args, env = pgEnv) {
  const result = spawnSync(binary, args, { env, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`${binary} failed: ${result.stderr || result.error?.message}`);
  return result.stdout.trim();
}
async function checksum(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
if (command === "backup") {
  const root = resolve(argument ?? process.env.BACKUP_DIRECTORY ?? ".context/backups");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const id = new Date().toISOString().replaceAll(":", "-");
  const file = join(root, `${id}.dump`);
  run("pg_dump", ["--format=custom", "--file", file]);
  writeFileSync(`${file}.json`, JSON.stringify({ createdAt: new Date().toISOString(), sha256: await checksum(file),
    database: pgEnv.PGDATABASE, format: "pg_dump-custom", retentionDays: 30 }, null, 2), { mode: 0o600 });
  // Only delete snapshots managed by this tool, after a new backup succeeds.
  for (const name of readdirSync(root)) {
    if (!/^\d{4}-\d\d-\d\dT[\d.-]+Z\.dump$/.test(name)) continue;
    const candidate = join(root, name);
    if (Date.now() - statSync(candidate).mtimeMs > 30 * 86400_000 && readdirSync(root).includes(`${name}.json`)) {
      rmSync(candidate); rmSync(`${candidate}.json`);
    }
  }
  console.log(`Backup created: ${file}`);
} else if (command === "verify") {
  if (!argument) throw new Error("Supply a backup .dump path");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname)) throw new Error("Restore verification requires a local isolated Supabase cluster");
  const file = resolve(argument);
  const manifest = JSON.parse(readFileSync(`${file}.json`, "utf8"));
  if (await checksum(file) !== manifest.sha256) throw new Error("Backup checksum mismatch");
  const database = `restore_check_${Date.now()}`;
  run("createdb", [database]);
  try {
    const restoreEnv = { ...pgEnv, PGDATABASE: database, PGUSER: process.env.RESTORE_DATABASE_USER ?? pgEnv.PGUSER };
    // pg_graphql's wrapper is provisioned by Supabase after extension setup.
    // Its dump contains only an ACL, not its definition. Preserve all application
    // grants; omit that one platform-generated ACL in this scratch verification.
    const listFile = `${file}.restore-list`;
    const toc = run("pg_restore", ["--list", file]);
    writeFileSync(listFile, toc.split("\n").filter(line => !line.includes("ACL graphql_public FUNCTION graphql(")).join("\n"), { mode: 0o600 });
    try { run("pg_restore", ["--exit-on-error", "--no-owner", "--use-list", listFile, "--dbname", database, file], restoreEnv); }
    finally { rmSync(listFile); }
    const count = run("psql", ["-XAt", "-v", "ON_ERROR_STOP=1", "-c", "SELECT count(*) FROM public.pages_v2"], restoreEnv);
    console.log(`Isolated restore verified; ${count} pages restored.`);
  } finally { run("dropdb", [database]); }
} else throw new Error("Usage: node scripts/database-recovery.mjs backup [directory] | verify <snapshot.dump>");
