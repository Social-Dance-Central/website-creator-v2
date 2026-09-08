import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { Music, Users, Disc3, FileText, type LucideIcon } from "lucide-react";

interface CustomDetail {
  title?: string;
  description?: string;
}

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
        onAdd={() => { onChange([...items, ""]); }}
        addLabel={addLabel}
        emptyLabel={emptyLabel}
        renderItem={(item, index) => ({
          icon: <Icon />,
          label: item || `${itemNoun} ${String(index + 1)}`,
          onDelete: () => { onChange(items.filter((_, i) => i !== index)); },
          name: (
            <Input
              value={item}
              onChange={(e) => {
                const updated = [...items];
                updated[index] = e.target.value;
                onChange(updated);
              }}
              placeholder={placeholder}
              aria-label={`${itemNoun} ${String(index + 1)}`}
              className="h-[26px] border-0 bg-transparent px-0 text-[13px] font-semibold text-chrome-ink shadow-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
            />
          ),
          control: null,
        })}
      />
    </div>
  );
}

export default function DetailsEditor({ content, onContentChange }: DetailsEditorProps) {
  const danceStyles = Array.isArray(content.danceStyles) ? (content.danceStyles as string[]) : [];
  const instructors = Array.isArray(content.instructors) ? (content.instructors as string[]) : [];
  const djs = Array.isArray(content.djs) ? (content.djs as string[]) : [];
  const dressCode = typeof content.dressCode === "string" ? content.dressCode : "";
  const customDetails = Array.isArray(content.customDetails) ? (content.customDetails as CustomDetail[]) : [];

  return (
    <div className="space-y-6">
      <StringList
        label="Dance styles"
        icon={Music}
        items={danceStyles}
        placeholder="e.g., Salsa"
        addLabel="Add style"
        emptyLabel="No dance styles added yet."
        itemNoun="Dance style"
        onChange={(items) => { onContentChange({ danceStyles: items }); }}
      />

      <StringList
        label="Instructors"
        icon={Users}
        items={instructors}
        placeholder="Instructor name"
        addLabel="Add instructor"
        emptyLabel="No instructors added yet."
        itemNoun="Instructor"
        onChange={(items) => { onContentChange({ instructors: items }); }}
      />

      <StringList
        label="DJs"
        icon={Disc3}
        items={djs}
        placeholder="DJ name"
        addLabel="Add DJ"
        emptyLabel="No DJs added yet."
        itemNoun="DJ"
        onChange={(items) => { onContentChange({ djs: items }); }}
      />

      <FieldRow label="Dress code">
        <Input
          value={dressCode}
          onChange={(e) => { onContentChange({ dressCode: e.target.value }); }}
          placeholder="e.g., Smart casual"
        />
      </FieldRow>

      <div className="space-y-2">
        <PanelFieldLabel>Custom details</PanelFieldLabel>
        <ChromeItemList
          items={customDetails}
          getKey={(_, i) => String(i)}
          reorderable={false}
          onAdd={() => { onContentChange({ customDetails: [...customDetails, { title: "", description: "" }] }); }}
          addLabel="Add detail"
          emptyLabel="No custom details added yet."
          renderItem={(detail, index) => ({
            icon: <FileText />,
            label: detail.title || `Detail ${String(index + 1)}`,
            onDelete: () => { onContentChange({ customDetails: customDetails.filter((_, i) => i !== index) }); },
            name: (
              <Input
                value={detail.title ?? ""}
                onChange={(e) => {
                  const updated = [...customDetails];
                  updated[index] = { ...detail, title: e.target.value };
                  onContentChange({ customDetails: updated });
                }}
                placeholder="Detail title"
                aria-label={`Detail ${String(index + 1)} title`}
                className="h-[26px] border-0 bg-transparent px-0 text-[13px] font-semibold text-chrome-ink shadow-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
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
                placeholder="Detail description"
                aria-label={`Detail ${String(index + 1)} description`}
                rows={2}
              />
            ),
          })}
        />
      </div>
    </div>
  );
}
