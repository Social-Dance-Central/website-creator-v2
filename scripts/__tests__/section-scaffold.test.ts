// @vitest-environment node
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  applySectionScaffoldPlan,
  createSectionScaffoldPlan,
  parseSectionScaffoldArgs,
} from "../section-scaffold.ts";

const TARGET_FIXTURES: Record<string, string> = {
  "src/constants/section-types.ts": `export const SECTION_TYPE = {\n  // section-scaffold:type-constant\n} as const;\nexport const SECTION_TYPES = [\n  // section-scaffold:type-config\n];\n`,
  "src/constants/defaults.ts": `const labels = {\n  // section-scaffold:default-label\n};\n`,
  "src/schemas/section-content.ts": `// section-scaffold:content-schema\nconst map = {\n  // section-scaffold:content-map\n};\n`,
  "src/schemas/section.ts": `import {\n  // section-scaffold:schema-import\n} from "./section-content";\nconst types = [\n  // section-scaffold:type-enum\n];\nconst union = [\n  // section-scaffold:section-union\n];\n`,
  "src/lib/section-layout-matrix.ts": `const layouts = {\n  // section-scaffold:allowed-layout\n};\n`,
  "src/components/public/sections/section-loaders.ts": `const loaders = {\n  // section-scaffold:public-loader\n};\n// section-scaffold:public-component\n`,
  "src/components/public/sections/SectionRenderer.tsx": `import {\n  // section-scaffold:public-import\n} from "./section-loaders";\nswitch (type) {\n  // section-scaffold:render-case\n}\n`,
  "src/components/editor/section-editors/SectionEditorRegistry.tsx": `const editors = {\n  // section-scaffold:editor-registry\n};\n`,
  "src/components/editor/panels/sectionTypeIcon.ts": `import {\n  // section-scaffold:icon-import\n} from "lucide-react";\nconst ICON_MAP = {\n  // section-scaffold:icon-entry\n} satisfies Record<SectionIconName, LucideIcon>;\n`,
};

const ICONS_PATH = "src/components/editor/panels/sectionTypeIcon.ts";

/** Count `  <Icon>,` registration lines (one in the import list, one in ICON_MAP). */
function countIconLines(source: string, icon: string): number {
  return source.split("\n").filter((line) => line.trim() === `${icon},`).length;
}

const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(path.join(tmpdir(), "section-scaffold-"));
  roots.push(root);
  for (const [relativePath, content] of Object.entries(TARGET_FIXTURES)) {
    const absolutePath = path.join(root, relativePath);
    mkdirSync(path.dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, content);
  }
  return root;
}

afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop() ?? "", { recursive: true, force: true });
});

describe("section scaffolder", () => {
  it("parses defaults and validates explicit options", () => {
    expect(parseSectionScaffoldArgs(["team_grid", "Team Grid"])).toMatchObject({
      icon: "FileText",
      category: "content",
      layout: "narrow",
    });
    expect(() => parseSectionScaffoldArgs(["Bad-Type", "Bad"])).toThrow(/lowercase/);
    expect(() => parseSectionScaffoldArgs(["good", "Good", "--layout", "huge"])).toThrow(/narrow or wide/);
  });

  it("plans and applies every registration plus architecture-compatible files", () => {
    const root = makeRoot();
    const options = parseSectionScaffoldArgs([
      "team_grid",
      "Team Grid",
      "--icon",
      "Users",
      "--category",
      "content",
      "--layout",
      "wide",
    ]);
    const plan = createSectionScaffoldPlan(root, options);
    expect(plan.files).toHaveLength(12);
    expect(plan.files.find((file) => file.path.endsWith("TeamGridEditor.tsx"))?.content)
      .toContain("FieldRow");
    expect(plan.files.find((file) => file.path.endsWith("TeamGridSection.tsx"))?.content)
      .toContain("export default function TeamGridSection");

    applySectionScaffoldPlan(root, plan);
    expect(readFileSync(path.join(root, "src/constants/section-types.ts"), "utf8"))
      .toContain('TEAM_GRID: "team_grid"');
    expect(readFileSync(path.join(root, "src/lib/section-layout-matrix.ts"), "utf8"))
      .toContain("team_grid: WIDE_ONLY");
    expect(readFileSync(path.join(root, "src/components/public/sections/SectionRenderer.tsx"), "utf8"))
      .toContain("<TeamGridSection text={str(c.text)} />");
    // ICON_MAP in sectionTypeIcon.ts is compile-time exhaustive over the SECTION_TYPES
    // icon literals, so the scaffolder must register the icon (import + map entry) too.
    expect(countIconLines(readFileSync(path.join(root, ICONS_PATH), "utf8"), "Users")).toBe(2);
  });

  it("does not re-register an icon that sectionTypeIcon.ts already maps", () => {
    const root = makeRoot();
    writeFileSync(
      path.join(root, ICONS_PATH),
      `import {\n  FileText,\n  // section-scaffold:icon-import\n} from "lucide-react";\nconst ICON_MAP = {\n  FileText,\n  // section-scaffold:icon-entry\n} satisfies Record<SectionIconName, LucideIcon>;\n`,
    );

    // No --icon flag → defaults to FileText, which is already imported and mapped.
    const plan = createSectionScaffoldPlan(root, parseSectionScaffoldArgs(["team_grid", "Team Grid"]));
    applySectionScaffoldPlan(root, plan);

    // A duplicate import/key would be a compile error, so the entry must stay singular.
    expect(countIconLines(readFileSync(path.join(root, ICONS_PATH), "utf8"), "FileText")).toBe(2);
  });

  it("does not write anything when a required marker is missing", () => {
    const root = makeRoot();
    const target = path.join(root, "src/constants/defaults.ts");
    writeFileSync(target, "const labels = {};\n");
    const before = readFileSync(path.join(root, "src/constants/section-types.ts"), "utf8");
    expect(() => createSectionScaffoldPlan(root, parseSectionScaffoldArgs(["team", "Team"])))
      .toThrow(/Expected exactly one/);
    expect(readFileSync(path.join(root, "src/constants/section-types.ts"), "utf8")).toBe(before);
  });
});
