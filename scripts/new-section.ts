import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  applySectionScaffoldPlan,
  createSectionScaffoldPlan,
  parseSectionScaffoldArgs,
} from "./section-scaffold.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

try {
  const options = parseSectionScaffoldArgs(process.argv.slice(2));
  const plan = createSectionScaffoldPlan(projectRoot, options);
  applySectionScaffoldPlan(projectRoot, plan);

  /* eslint-disable no-console */
  console.log(`Created and registered section type: ${options.type}`);
  for (const file of plan.files.filter((entry) => entry.kind === "create")) {
    console.log(`  ${file.path}`);
  }
  const componentName = options.type.replace(/(^|_)([a-z])/g, (_match, _prefix: string, letter: string) => letter.toUpperCase());
  console.log("\nNext:");
  console.log("  1. Replace the generated text field with the section's real schema and shared editor controls.");
  console.log("  2. The scaffold does NOT touch the database or the server mirror. Add both by hand:");
  console.log(`       - supabase/migrations/<timestamp>_add_${options.type}_section_type.sql`);
  console.log(`         with ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS '${options.type}';`);
  console.log(`       - "${options.type}" in SECTION_TYPE_VALUES (server/shared/section-enums.ts)`);
  console.log("       (without these a save containing the new type fails with 22P02).");
  console.log("  3. App-only or plugin-owned type? Set appModeOnly / plugin on its entry in");
  console.log("     src/constants/section-types.ts (sectionTypeRenders reads both).");
  console.log("  4. npm run typecheck");
  console.log(`  5. npx vitest run src/components/public/sections/__tests__/${componentName}Section.test.tsx src/components/public/__tests__/ssg-prerender.test.tsx src/components/editor/section-editors/__tests__/registry-exhaustiveness.test.tsx src/schemas/__tests__/section-type-sql-parity.test.ts src/schemas/__tests__/section-enum-shared-parity.test.ts`);
  console.log("  6. npm run graph:build -- --stamp <generated renderer> <generated editor>");
  /* eslint-enable no-console */
} catch (error) {
  /* eslint-disable no-console */
  console.error(error instanceof Error ? error.message : String(error));
  /* eslint-enable no-console */
  process.exitCode = 1;
}
