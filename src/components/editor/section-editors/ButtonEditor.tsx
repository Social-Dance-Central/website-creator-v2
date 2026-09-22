import { useTranslation } from "react-i18next";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { buttonConfigFromButtonSection, buttonConfigToButtonSection } from "@/schemas/button";
import { toStr } from "@/lib/public/coerce";

interface ButtonEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  sections?: { id: string; label: string }[];
}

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
        onChange={(patch) => { onContentChange(buttonConfigToButtonSection(patch)); }}
        sections={sections}
        showAnimate
      />

      {/* Alignment stays section-level (not part of the shared per-button config). */}
      <FieldRow label={t("Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Alignment")}
          value={buttonAlignment}
          onChange={(v) => { onContentChange({ buttonAlignment: v }); }}
          options={ALIGNMENT_OPTIONS}
        />
      </FieldRow>
    </div>
  );
}
