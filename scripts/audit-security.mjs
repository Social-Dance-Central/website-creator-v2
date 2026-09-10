import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const exceptions = JSON.parse(readFileSync(new URL("../docs/security-audit-exceptions.json", import.meta.url), "utf8"));
const severity = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 };
let failed = false;
for (const entry of exceptions) {
  if (Date.parse(entry.expires) <= Date.now()) {
    console.error(`Expired security exception: ${entry.advisory}`);
    failed = true;
  }
}
for (const directory of [".", "server/worker/export-package"]) {
  const result = spawnSync("npm", ["audit", "--json", "--audit-level=moderate"], {
    cwd: directory, encoding: "utf8", maxBuffer: 10 * 1024 * 1024,
  });
  let report;
  try { report = JSON.parse(result.stdout); }
  catch { throw new Error(`Could not read audit report for ${directory}`); }
  if (result.error || report.error || !report.vulnerabilities) throw new Error(`Audit unavailable for ${directory}`);
  const seen = new Set();
  for (const vulnerability of Object.values(report.vulnerabilities)) {
    for (const advisory of vulnerability.via) {
      if (typeof advisory === "string" || (severity[advisory.severity] ?? 4) < 2 || seen.has(advisory.url)) continue;
      seen.add(advisory.url);
      const exception = exceptions.find(entry => entry.advisory === advisory.url && entry.package === advisory.name &&
        entry.range === advisory.range && entry.directory === directory && entry.severity === advisory.severity && Date.parse(entry.expires) > Date.now());
      console.log(`${directory}: ${exception ? "temporary exception" : "BLOCKED"}: ${advisory.url}`);
      if (!exception) failed = true;
    }
  }
}
process.exitCode = failed ? 1 : 0;
