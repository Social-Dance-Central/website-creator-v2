import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const sectionType = process.argv[2];
const label = process.argv[3];

if (!sectionType || !label) {
  /* eslint-disable no-console */
  console.error("Usage: npx tsx scripts/new-section.ts <section-type> <Label>");
  console.error("Example: npx tsx scripts/new-section.ts my_section 'My Section'");
  /* eslint-enable no-console */
  process.exit(1);
}

if (!/^[a-z][a-z0-9_]*$/.test(sectionType)) {
  /* eslint-disable no-console */
  console.error("Section type must be lowercase alphanumeric with underscores (e.g., my_section)");
  /* eslint-enable no-console */
  process.exit(1);
}
if (!/^[\w\s-]+$/.test(label)) {
  /* eslint-disable no-console */
  console.error("Label must be alphanumeric with spaces/hyphens");
  /* eslint-enable no-console */
  process.exit(1);
}

const pascal = sectionType
  .split("_")
  .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
  .join("");

const srcRoot = path.resolve(__dirname, "../src");
const editorDir = path.join(srcRoot, "components/editor/section-editors");
const rendererDir = path.join(srcRoot, "components/public/sections");
const testDir = path.join(srcRoot, "test/sections");

const editorFile = path.join(editorDir, `${pascal}Editor.tsx`);
const rendererFile = path.join(rendererDir, `${pascal}Section.tsx`);
const testFile = path.join(testDir, `${pascal}Section.test.tsx`);

const force = process.argv.includes("--force");
const existing = [editorFile, rendererFile, testFile].filter((f) => fs.existsSync(f));
if (existing.length > 0 && !force) {
  /* eslint-disable no-console */
  console.error("Refusing to overwrite existing files:");
  for (const f of existing) console.error(`  ${path.relative(process.cwd(), f)}`);
  console.error("Re-run with --force to overwrite.");
  /* eslint-enable no-console */
  process.exit(1);
}

fs.mkdirSync(editorDir, { recursive: true });
fs.mkdirSync(rendererDir, { recursive: true });
fs.mkdirSync(testDir, { recursive: true });

const editorContent = `import type { Section } from "@/types";

interface ${pascal}EditorProps {
  section: Section;
  onChange: (section: Section) => void;
}

export function ${pascal}Editor({ section, onChange }: ${pascal}EditorProps) {
  return (
    <div>
      <p>Editor for {section.type}</p>
    </div>
  );
}
`;

const rendererContent = `import type { Section } from "@/types";

interface ${pascal}SectionProps {
  section: Section;
}

export function ${pascal}Section({ section }: ${pascal}SectionProps) {
  return (
    <div data-section-type={section.type}>
      <p>${label} section</p>
    </div>
  );
}
`;

const testContent = `import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { ${pascal}Section } from "@/components/public/sections/${pascal}Section";
import type { Section } from "@/types";

const mockSection: Section = {
  id: "test-id",
  type: "${sectionType}",
  label: "${label}",
  show: true,
  sort_order: 0,
  layout: "card",
  content: {} as never,
};

describe("${pascal}Section", () => {
  it("renders without crashing", () => {
    render(<${pascal}Section section={mockSection} />);
    expect(screen.getByText("${label} section")).toBeInTheDocument();
  });
});
`;

fs.writeFileSync(editorFile, editorContent);
fs.writeFileSync(rendererFile, rendererContent);
fs.writeFileSync(testFile, testContent);

/* eslint-disable no-console */
console.log(`\nCreated files for section type: ${sectionType}\n`);
console.log(`  Editor:   src/components/editor/section-editors/${pascal}Editor.tsx`);
console.log(`  Renderer: src/components/public/sections/${pascal}Section.tsx`);
console.log(`  Test:     src/test/sections/${pascal}Section.test.tsx`);

console.log(`
Manual steps required:
1. src/constants/section-types.ts — add to SECTION_TYPE and SECTION_TYPES:
   ${sectionType.toUpperCase()}: "${sectionType}",
   { value: "${sectionType}", label: "${label}", icon: "...", description: "...", category: "..." },

2. src/constants/defaults.ts — add to DEFAULT_SECTION_LABELS:
   [SECTION_TYPE.${sectionType.toUpperCase()}]: "${label}",

3. src/schemas/section-content.ts — define and register the content schema:
   export const ${sectionType}ContentSchema = z.object({
     // TODO: define content fields
   });
   // then add to sectionContentSchemaMap:
   ${sectionType}: ${sectionType}ContentSchema,

4. src/schemas/section.ts — add to sectionTypeSchema enum and sectionSchema union:
   "${sectionType}",
   z.object({ ...baseSectionFields, type: z.literal("${sectionType}"), content: ${sectionType}ContentSchema }),

5. (Optional, once registry files exist) Register the editor and renderer:
   src/components/editor/section-editors/index.ts → ${sectionType}: ${pascal}Editor
   src/components/public/sections/index.ts → ${sectionType}: ${pascal}Section
`);
