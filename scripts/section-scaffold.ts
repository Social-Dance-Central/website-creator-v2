import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const CATEGORIES = ["content", "media", "venue", "commerce", "embed", "layout"] as const;
type SectionCategory = (typeof CATEGORIES)[number];

export interface SectionScaffoldOptions {
  type: string;
  label: string;
  icon: string;
  category: SectionCategory;
  layout: "narrow" | "wide";
}

export interface PlannedFile {
  path: string;
  content: string;
  kind: "create" | "update";
}

export interface SectionScaffoldPlan {
  options: SectionScaffoldOptions;
  files: PlannedFile[];
}

const TARGETS = {
  types: "src/constants/section-types.ts",
  defaults: "src/constants/defaults.ts",
  contentSchema: "src/schemas/section-content.ts",
  sectionSchema: "src/schemas/section.ts",
  layouts: "src/lib/section-layout-matrix.ts",
  publicLoaders: "src/components/public/sections/section-loaders.ts",
  publicRegistry: "src/components/public/sections/SectionRenderer.tsx",
  editorRegistry: "src/components/editor/section-editors/SectionEditorRegistry.tsx",
  sectionIcons: "src/components/editor/panels/sectionTypeIcon.ts",
} as const;

export function parseSectionScaffoldArgs(args: string[]): SectionScaffoldOptions {
  const type = args[0];
  const label = args[1];
  if (!type || !label) {
    throw new Error(
      'Usage: npm run new:section -- <type> "<Label>" --icon <LucideIcon> --category <category> [--layout narrow|wide]',
    );
  }
  if (!/^[a-z][a-z0-9_]*$/.test(type)) {
    throw new Error("Section type must be lowercase alphanumeric with underscores (for example, team_grid)");
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\s-]*$/u.test(label)) {
    throw new Error("Label must contain only letters, numbers, spaces, or hyphens");
  }

  const valueAfter = (flag: string): string | undefined => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const icon = valueAfter("--icon") ?? "FileText";
  if (!/^[A-Z][A-Za-z0-9]*$/.test(icon)) {
    throw new Error("--icon must be a PascalCase Lucide icon name");
  }
  const category = valueAfter("--category") ?? "content";
  if (!CATEGORIES.includes(category as SectionCategory)) {
    throw new Error(`--category must be one of: ${CATEGORIES.join(", ")}`);
  }
  const layout = valueAfter("--layout") ?? "narrow";
  if (layout !== "narrow" && layout !== "wide") {
    throw new Error("--layout must be narrow or wide");
  }

  return { type, label, icon, category: category as SectionCategory, layout };
}

const toPascal = (type: string): string =>
  type
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

function insertBeforeMarker(content: string, markerName: string, insertion: string): string {
  const marker = `// section-scaffold:${markerName}`;
  const lines = content.split("\n");
  const indexes = lines.flatMap((line, index) => line.trim() === marker ? [index] : []);
  if (indexes.length !== 1) {
    throw new Error(`Expected exactly one ${marker}, found ${String(indexes.length)}`);
  }
  lines.splice(indexes[0] ?? 0, 0, ...insertion.split("\n"));
  return lines.join("\n");
}

function readRequired(projectRoot: string, relativePath: string): string {
  const absolutePath = path.join(projectRoot, relativePath);
  if (!existsSync(absolutePath)) throw new Error(`Required file is missing: ${relativePath}`);
  return readFileSync(absolutePath, "utf8");
}

export function createSectionScaffoldPlan(
  projectRoot: string,
  options: SectionScaffoldOptions,
): SectionScaffoldPlan {
  const pascal = toPascal(options.type);
  const constant = options.type.toUpperCase();
  const editorPath = `src/components/editor/section-editors/${pascal}Editor.tsx`;
  const rendererPath = `src/components/public/sections/${pascal}Section.tsx`;
  const testPath = `src/components/public/sections/__tests__/${pascal}Section.test.tsx`;
  const createdPaths = [editorPath, rendererPath, testPath];
  const existing = createdPaths.filter((relativePath) => existsSync(path.join(projectRoot, relativePath)));
  if (existing.length > 0) {
    throw new Error(`Refusing to overwrite existing files:\n${existing.map((p) => `  ${p}`).join("\n")}`);
  }

  const contents = new Map<string, string>();
  for (const target of Object.values(TARGETS)) contents.set(target, readRequired(projectRoot, target));
  const typesSource = contents.get(TARGETS.types) ?? "";
  if (typesSource.includes(`"${options.type}"`)) {
    throw new Error(`Section type is already registered: ${options.type}`);
  }

  const update = (target: string, marker: string, insertion: string): void => {
    contents.set(target, insertBeforeMarker(contents.get(target) ?? "", marker, insertion));
  };

  update(TARGETS.types, "type-constant", `  ${constant}: "${options.type}",`);
  update(
    TARGETS.types,
    "type-config",
    `  { value: "${options.type}", label: "${options.label}", icon: "${options.icon}", description: "${options.label} content", category: "${options.category}" },`,
  );
  update(TARGETS.defaults, "default-label", `  [SECTION_TYPE.${constant}]: "${options.label}",`);
  update(
    TARGETS.contentSchema,
    "content-schema",
    `export const ${options.type}ContentSchema = z.object({\n  text: z.string().optional(),\n  title: z.string().optional(),\n  alignment: alignmentSchema,\n}).passthrough();\n`,
  );
  update(TARGETS.contentSchema, "content-map", `  ${options.type}: ${options.type}ContentSchema,`);
  update(TARGETS.sectionSchema, "schema-import", `  ${options.type}ContentSchema,`);
  update(TARGETS.sectionSchema, "type-enum", `  "${options.type}",`);
  update(
    TARGETS.sectionSchema,
    "section-union",
    `  z.object({ ...baseSectionFields, type: z.literal("${options.type}"), content: ${options.type}ContentSchema }),`,
  );
  update(
    TARGETS.layouts,
    "allowed-layout",
    `  ${options.type}: ${options.layout === "wide" ? "WIDE_ONLY" : "NARROW_OK"},`,
  );
  update(
    TARGETS.publicLoaders,
    "public-loader",
    `  [SECTION_TYPE.${constant}]: () => import("./${pascal}Section"),`,
  );
  update(
    TARGETS.publicLoaders,
    "public-component",
    `export const ${pascal}Section = lazy(SECTION_LOADERS[SECTION_TYPE.${constant}]);`,
  );
  update(TARGETS.publicRegistry, "public-import", `  ${pascal}Section,`);
  update(
    TARGETS.publicRegistry,
    "render-case",
    `      case SECTION_TYPE.${constant}:\n        return <${pascal}Section text={str(c.text)} />;\n`,
  );
  update(
    TARGETS.editorRegistry,
    "editor-registry",
    `  [SECTION_TYPE.${constant}]: lazy(() => import("./${pascal}Editor")),`,
  );
  // sectionTypeIcon.ts ICON_MAP is compile-time exhaustive over the SECTION_TYPES
  // `icon` literals, so a new type MUST bring its icon along or the app stops
  // type-checking. Icons are shared between section types, so only register one
  // that is not already imported/mapped (a duplicate would be a compile error too).
  const iconsSource = contents.get(TARGETS.sectionIcons) ?? "";
  const iconAlreadyMapped = iconsSource
    .split("\n")
    .some((line) => line.trim() === `${options.icon},`);
  if (!iconAlreadyMapped) {
    update(TARGETS.sectionIcons, "icon-import", `  ${options.icon},`);
    update(TARGETS.sectionIcons, "icon-entry", `  ${options.icon},`);
  }

  const editorContent = `import { FieldRow } from "@/components/editor/shared/FieldRow";
import { Input } from "@/components/ui/input";

interface ${pascal}EditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function ${pascal}Editor({ content, onContentChange }: ${pascal}EditorProps) {
  const text = typeof content.text === "string" ? content.text : "";

  return (
    <FieldRow label="${options.label} content">
      <Input
        value={text}
        onChange={(event) => { onContentChange({ text: event.target.value }); }}
        placeholder="Add ${options.label.toLowerCase()} content"
      />
    </FieldRow>
  );
}
`;
  const rendererContent = `interface ${pascal}SectionProps {
  text?: string;
}

export default function ${pascal}Section({ text }: ${pascal}SectionProps) {
  return <p>{text || "${options.label}"}</p>;
}
`;
  const testContent = `import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ${pascal}Section from "../${pascal}Section";

describe("${pascal}Section", () => {
  it("renders its configured content", () => {
    render(<${pascal}Section text="Example ${options.label}" />);
    expect(screen.getByText("Example ${options.label}")).toBeInTheDocument();
  });
});
`;

  return {
    options,
    files: [
      ...[...contents].map(([filePath, content]) => ({ path: filePath, content, kind: "update" as const })),
      { path: editorPath, content: editorContent, kind: "create" },
      { path: rendererPath, content: rendererContent, kind: "create" },
      { path: testPath, content: testContent, kind: "create" },
    ],
  };
}

export function applySectionScaffoldPlan(projectRoot: string, plan: SectionScaffoldPlan): void {
  for (const file of plan.files) {
    const absolutePath = path.join(projectRoot, file.path);
    mkdirSync(path.dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, file.content);
  }
}
