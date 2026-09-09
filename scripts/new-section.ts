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
  console.log("\nNext:");
  console.log("  1. Replace the generated text field with the section's real schema and shared editor controls.");
  console.log("  2. npm run typecheck");
  console.log(`  3. npx vitest run src/components/public/sections/__tests__/${options.type.replace(/(^|_)([a-z])/g, (_match, _prefix: string, letter: string) => letter.toUpperCase())}Section.test.tsx src/components/public/__tests__/ssg-prerender.test.tsx src/components/editor/section-editors/__tests__/registry-exhaustiveness.test.tsx`);
  console.log("  4. npm run graph:build -- --stamp <generated renderer> <generated editor>");
  /* eslint-enable no-console */
} catch (error) {
  /* eslint-disable no-console */
  console.error(error instanceof Error ? error.message : String(error));
  /* eslint-enable no-console */
  process.exitCode = 1;
}
