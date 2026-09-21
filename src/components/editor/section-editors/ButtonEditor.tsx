import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { buttonConfigFromButtonSection, buttonConfigToButtonSection } from "@/schemas/button";
import { toStr } from "@/lib/public/coerce";
import type { EditorProps } from "@/components/editor/section-editors/section-editor-props";
import type { ContentOf } from "@/lib/public/section-fields";
import { writeStr, type SectionContentPatch } from "@/lib/public/section-write";

const ALIGNMENT_OPTIONS: { value: string; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

// Tier 4 (sections type-safety hardening): typed per section type so onContentChange
// is checked against SectionContentPatch<"button"> instead of a loose Record — a
// typo'd/unknown key here is now a compile error.
type ButtonEditorProps = EditorProps<"button">;
type ButtonContent = ContentOf<"button">;

export default function ButtonEditor({ content, onContentChange, sections }: ButtonEditorProps) {
  const str = (key: string, fallback = "") => toStr(content[key], fallback);

  const buttonAlignment = str("buttonAlignment", "center");

  return (
    <div className="space-y-4">
      <ButtonConfigEditor
        value={buttonConfigFromButtonSection(content)}
        onChange={(patch) => {
          // buttonConfigToButtonSection is a cross-cutting normalizer shared by the
          // Button/pricing/hero/link-item surfaces (each with its own flat-key
          // namespace), so it stays loosely typed (`Record<string, unknown>`) at its
          // own boundary rather than being parameterized per call site. Every key it
          // writes HERE (buttonLabel/buttonType/buttonTarget/buttonStyle/
          // buttonSubtitle/buttonAnimate) is a declared buttonContentSchema key — this
          // cast documents that bridge, mirroring the writeRaw/writeLegacy escape
          // hatches (section-write.ts) for a declared-but-unchecked-here write.
          onContentChange(buttonConfigToButtonSection(patch) as SectionContentPatch<"button">);
        }}
        sections={sections}
        showAnimate
      />

      {/* Alignment stays section-level (not part of the shared per-button config). */}
      <FieldRow label="Alignment">
        <ChromeSegmented
          ariaLabel="Alignment"
          value={buttonAlignment}
          onChange={(v) => { onContentChange(writeStr<ButtonContent>("buttonAlignment", v)); }}
          options={ALIGNMENT_OPTIONS}
        />
      </FieldRow>
    </div>
  );
}
