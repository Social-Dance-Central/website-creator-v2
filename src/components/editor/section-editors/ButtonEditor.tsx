import { useTranslation } from "react-i18next";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { buttonConfigFromButtonSection, buttonConfigToButtonSection } from "@/schemas/button";
import { toStr } from "@/lib/public/coerce";
import type { EditorProps } from "@/components/editor/section-editors/section-editor-props";
import type { ContentOf } from "@/lib/public/section-fields";
import { writeStr, type SectionContentPatch } from "@/lib/public/section-write";

// Tier 4 (sections type-safety hardening): typed per section type so onContentChange
// is checked against SectionContentPatch<"button"> instead of a loose Record — a
// typo'd/unknown key here is now a compile error.
type ButtonEditorProps = EditorProps<"button">;
type ButtonContent = ContentOf<"button">;

export default function ButtonEditor({ content, onContentChange, sections }: ButtonEditorProps) {
  const { t } = useTranslation("editor");
  const ALIGNMENT_OPTIONS: { value: string; label: string }[] = [
    { value: "left", label: t("Left") },
    { value: "center", label: t("Center") },
    { value: "right", label: t("Right") },
  ];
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
          // cast documents that bridge, mirroring the writeRaw escape hatch
          // (section-write.ts) for a declared-but-unchecked-here write.
          onContentChange(buttonConfigToButtonSection(patch) as SectionContentPatch<"button">);
        }}
        sections={sections}
        showAnimate
      />

      {/* Alignment stays section-level (not part of the shared per-button config). */}
      <FieldRow label={t("Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Alignment")}
          value={buttonAlignment}
          onChange={(v) => { onContentChange(writeStr<ButtonContent>("buttonAlignment", v)); }}
          options={ALIGNMENT_OPTIONS}
        />
      </FieldRow>
    </div>
  );
}
