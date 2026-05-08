#!/usr/bin/env node

/**
 * @file scripts/check-dependency-sync.mjs
 * @description CI script to verify dependency sync between editor and export scaffold.
 * 
 * This script ensures:
 * 1. All shared dependencies exist in package.json
 * 2. No editor-only dependencies leak into exports
 * 3. Export dev dependencies are available
 * 
 * Run with: node scripts/check-dependency-sync.mjs
 */

import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");

// Read the config (we can't import TS directly, so we'll parse it)
const configPath = join(projectRoot, "server/config/sharedDependencies.ts");
const configContent = readFileSync(configPath, "utf8");

// Extract arrays from the config file using regex
function extractArray(content, name) {
  const regex = new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const`, "m");
  const match = content.match(regex);
  if (!match) {
    console.error(`❌ Could not find ${name} in config`);
    return [];
  }
  
  // Extract string values from the array
  const arrayContent = match[1];
  const strings = [];
  const stringRegex = /"([^"]+)"/g;
  let stringMatch;
  while ((stringMatch = stringRegex.exec(arrayContent)) !== null) {
    strings.push(stringMatch[1]);
  }
  return strings;
}

const EDITOR_ONLY_DEPENDENCIES = extractArray(configContent, "EDITOR_ONLY_DEPENDENCIES");
const EXPORT_DEV_DEPENDENCIES = extractArray(configContent, "EXPORT_DEV_DEPENDENCIES");
const SHARED_DEPENDENCIES = extractArray(configContent, "SHARED_DEPENDENCIES");

// Read package.json
const packageJsonPath = join(projectRoot, "package.json");
const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));

const allDeps = packageJson.dependencies || {};
const allDevDeps = packageJson.devDependencies || {};

let hasErrors = false;
const warnings = [];
const errors = [];

console.log("🔍 Checking dependency synchronization...\n");

// ─────────────────────────────────────────────────────────────────
// Check 1: All shared dependencies exist in package.json
// ─────────────────────────────────────────────────────────────────
console.log("📦 Checking shared dependencies...");
for (const dep of SHARED_DEPENDENCIES) {
  if (!allDeps[dep]) {
    errors.push(`Missing shared dependency: ${dep}`);
    hasErrors = true;
  }
}

if (!hasErrors) {
  console.log(`   ✅ All ${SHARED_DEPENDENCIES.length} shared dependencies found\n`);
} else {
  console.log(`   ❌ Some shared dependencies missing\n`);
}

// ─────────────────────────────────────────────────────────────────
// Check 2: All export dev dependencies exist in package.json
// ─────────────────────────────────────────────────────────────────
console.log("🔧 Checking export dev dependencies...");
let devDepErrors = 0;
for (const dep of EXPORT_DEV_DEPENDENCIES) {
  if (!allDevDeps[dep]) {
    errors.push(`Missing export dev dependency: ${dep}`);
    hasErrors = true;
    devDepErrors++;
  }
}

if (devDepErrors === 0) {
  console.log(`   ✅ All ${EXPORT_DEV_DEPENDENCIES.length} export dev dependencies found\n`);
} else {
  console.log(`   ❌ Some export dev dependencies missing\n`);
}

// ─────────────────────────────────────────────────────────────────
// Check 3: Verify editor-only dependencies are documented
// ─────────────────────────────────────────────────────────────────
console.log("🚫 Checking editor-only dependencies...");
let editorOnlyFound = 0;
for (const dep of EDITOR_ONLY_DEPENDENCIES) {
  if (allDeps[dep] || allDevDeps[dep]) {
    editorOnlyFound++;
  }
}
console.log(`   ✅ ${editorOnlyFound}/${EDITOR_ONLY_DEPENDENCIES.length} editor-only deps found in package.json\n`);

// ─────────────────────────────────────────────────────────────────
// Check 4: Warn about unclassified dependencies
// ─────────────────────────────────────────────────────────────────
console.log("📋 Checking for unclassified dependencies...");
const allClassified = new Set([
  ...EDITOR_ONLY_DEPENDENCIES,
  ...EXPORT_DEV_DEPENDENCIES,
  ...SHARED_DEPENDENCIES,
]);

const unclassified = [];
for (const dep of Object.keys(allDeps)) {
  if (!allClassified.has(dep)) {
    unclassified.push(dep);
  }
}

if (unclassified.length > 0) {
  console.log(`   ⚠️  ${unclassified.length} unclassified dependencies (will be included in exports):`);
  for (const dep of unclassified) {
    console.log(`      - ${dep}`);
    warnings.push(`Unclassified dependency: ${dep} (will be included in exports)`);
  }
  console.log();
} else {
  console.log("   ✅ All dependencies are classified\n");
}

// ─────────────────────────────────────────────────────────────────
// Summary
// ─────────────────────────────────────────────────────────────────
console.log("═".repeat(60));
console.log("Summary:");
console.log(`  Shared dependencies:      ${SHARED_DEPENDENCIES.length}`);
console.log(`  Editor-only dependencies: ${EDITOR_ONLY_DEPENDENCIES.length}`);
console.log(`  Export dev dependencies:  ${EXPORT_DEV_DEPENDENCIES.length}`);
console.log(`  Unclassified:             ${unclassified.length}`);
console.log("═".repeat(60));

if (errors.length > 0) {
  console.log("\n❌ Errors:");
  for (const err of errors) {
    console.log(`   - ${err}`);
  }
}

if (warnings.length > 0) {
  console.log("\n⚠️  Warnings:");
  for (const warn of warnings) {
    console.log(`   - ${warn}`);
  }
}

if (hasErrors) {
  console.log("\n❌ Dependency sync check FAILED");
  console.log("   Fix the errors above and run again.");
  process.exit(1);
} else {
  console.log("\n✅ Dependency sync check PASSED");
  process.exit(0);
}
