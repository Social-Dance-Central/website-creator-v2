import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import type { CustomDetail } from "@/types";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { Textarea } from "@/components/ui/textarea";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { Music, Users, Disc3, FileText, type LucideIcon } from "lucide-react";
import {
  appendPrimitiveArrayItem,
  removePrimitiveArrayItem,
  replacePrimitiveArrayItem,
} from "@/lib/editor/primitive-array-identity";

interface DetailsEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

function StringList({
  label,
  icon: Icon,
  items,
  placeholder,
  addLabel,
  emptyLabel,
  itemNoun,
  onChange,
}: {
  label: string;
  icon: LucideIcon;
  items: string[];
  placeholder: string;
  addLabel: string;
  emptyLabel: string;
  itemNoun: string;
  onChange: (items: string[]) => void;
}) {
  return (
    <div className="space-y-2">
      <PanelFieldLabel>{label}</PanelFieldLabel>
      <ChromeItemList
        items={items}
        getKey={(_, i) => String(i)}
        reorderable={false}
        onAdd={() => { onChange(appendPrimitiveArrayItem(items, "")); }}
        addLabel={addLabel}
        emptyLabel={emptyLabel}
        renderItem={(item, index) => ({
          icon: <Icon />,
          label: item || `${itemNoun} ${String(index + 1)}`,
          onDelete: () => { onChange(removePrimitiveArrayItem(items, index)); },
          name: (
            <InlineTitleInput
              value={item}
              onChange={(e) => {
                onChange(replacePrimitiveArrayItem(items, index, e.target.value));
              }}
              placeholder={placeholder}
              aria-label={`${itemNoun} ${String(index + 1)}`}
            />
          ),
          control: null,
        })}
      />
    </div>
  );
}

export default function DetailsEditor({ content, onContentChange }: DetailsEditorProps) {
  const { t } = useTranslation("editor");
  const danceStyles = Array.isArray(content.danceStyles) ? (content.danceStyles as string[]) : [];
  const instructors = Array.isArray(content.instructors) ? (content.instructors as string[]) : [];
  const djs = Array.isArray(content.djs) ? (content.djs as string[]) : [];
  const dressCode = typeof content.dressCode === "string" ? content.dressCode : "";
  const customDetails = Array.isArray(content.customDetails) ? (content.customDetails as CustomDetail[]) : [];

  return (
    <div className="space-y-6">
      <StringList
        label={t("Dance styles")}
        icon={Music}
        items={danceStyles}
        placeholder={t("e.g., Salsa")}
        addLabel={t("Add style")}
        emptyLabel={t("No dance styles added yet.")}
        itemNoun={t("Dance style")}
        onChange={(items) => { onContentChange({ danceStyles: items }); }}
      />

      <StringList
        label={t("Instructors")}
        icon={Users}
        items={instructors}
        placeholder={t("Instructor name")}
        addLabel={t("Add instructor")}
        emptyLabel={t("No instructors added yet.")}
        itemNoun={t("Instructor")}
        onChange={(items) => { onContentChange({ instructors: items }); }}
      />

      <StringList
        label={t("DJs")}
        icon={Disc3}
        items={djs}
        placeholder={t("DJ name")}
        addLabel={t("Add DJ")}
        emptyLabel={t("No DJs added yet.")}
        itemNoun={t("DJ")}
        onChange={(items) => { onContentChange({ djs: items }); }}
      />

      <FieldRow label={t("Dress code")}>
        <Input
          value={dressCode}
          onChange={(e) => { onContentChange({ dressCode: e.target.value }); }}
          placeholder={t("e.g., Smart casual")}
        />
      </FieldRow>

      <div className="space-y-2">
        <PanelFieldLabel>{t("Custom details")}</PanelFieldLabel>
        <ChromeItemList
          items={customDetails}
          getKey={(_, i) => String(i)}
          reorderable={false}
          onAdd={() => {
            onContentChange({
              customDetails: [
                ...customDetails,
                { id: crypto.randomUUID(), title: "", description: "" },
              ],
            });
          }}
          addLabel={t("Add detail")}
          emptyLabel={t("No custom details added yet.")}
          renderItem={(detail, index) => ({
            icon: <FileText />,
            label: detail.title || t("Detail {{n}}", { n: index + 1 }),
            onDelete: () => { onContentChange({ customDetails: customDetails.filter((_, i) => i !== index) }); },
            name: (
              <InlineTitleInput
                value={detail.title ?? ""}
                onChange={(e) => {
                  const updated = [...customDetails];
                  updated[index] = { ...detail, title: e.target.value };
                  onContentChange({ customDetails: updated });
                }}
                placeholder={t("Detail title")}
                aria-label={t("Detail {{n}} title", { n: index + 1 })}
              />
            ),
            control: (
              <Textarea
                value={detail.description ?? ""}
                onChange={(e) => {
                  const updated = [...customDetails];
                  updated[index] = { ...detail, description: e.target.value };
                  onContentChange({ customDetails: updated });
                }}
                placeholder={t("Detail description")}
                aria-label={t("Detail {{n}} description", { n: index + 1 })}
                rows={2}
              />
            ),
          })}
        />
      </div>
    </div>
  );
}
