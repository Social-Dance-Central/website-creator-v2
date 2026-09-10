import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const url = new URL(process.env.DATABASE_URL ?? "");
const result = spawnSync("psql", ["-XAt", "-v", "ON_ERROR_STOP=1", "-c", `
  SELECT coalesce(json_agg(inventory),'[]'::json) FROM (
    SELECT p.id, p.slug, p.status, p.github_repo_name,
      s.settings->>'canonical_url' AS canonical_url,
      EXISTS (SELECT 1 FROM sections WHERE page_id=p.id AND type='form' AND visible) AS has_forms,
      EXISTS (SELECT 1 FROM sections WHERE page_id=p.id AND type IN ('script','shortcode') AND visible) AS has_widgets
    FROM pages_v2 p LEFT JOIN page_settings s ON s.page_id=p.id
    WHERE p.status='published' OR coalesce(p.github_repo_name,'')<>''
    ORDER BY p.id
  ) inventory`], { encoding: "utf8", env: { ...process.env,
    PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1),
    PGSSLMODE: url.searchParams.get("sslmode") ?? "prefer" } });
if (result.status !== 0) throw new Error("Could not read republish inventory");
const pages = JSON.parse(result.stdout);
const destination = process.argv[2] ?? ".context/republish-inventory.json";
writeFileSync(destination, JSON.stringify({ generatedAt: new Date().toISOString(),
  pages: pages.map(page => ({ ...page, republishStatus: "pending", verifiedCommit: null })) }, null, 2), { mode: 0o600 });
console.log(`Prepared ${pages.length} sites for republish review: ${destination}`);
