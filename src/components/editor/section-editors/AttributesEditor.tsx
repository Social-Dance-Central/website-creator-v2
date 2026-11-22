import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AttributeItem } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { Plus, X, ExternalLink } from "lucide-react";
import { getIconComponent } from "@/components/editor/shared/iconUtils";
import { IconPicker } from "@/components/editor/shared/IconPicker";

interface AttributesEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

function normalizeAttributes(raw: unknown): AttributeItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((attr) =>
    typeof attr === "string"
      ? { label: attr, icon: "check" }
      : { icon: "check", ...(attr as AttributeItem) }
  );
}

export default function AttributesEditor({ content, onContentChange }: AttributesEditorProps) {
  const { t } = useTranslation("editor");
  const ALIGNMENT_OPTIONS: { value: string; label: string }[] = [
    { value: "left", label: t("Left") },
    { value: "center", label: t("Center") },
    { value: "right", label: t("Right") },
  ];
  const [inputValue, setInputValue] = useState("");
  const [urlValue, setUrlValue] = useState("");
  const [selectedIcon, setSelectedIcon] = useState("check");
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingUrlIndex, setEditingUrlIndex] = useState<number | null>(null);

  const attributes = normalizeAttributes(content.attributes);
  const alignment = typeof content.alignment === "string" ? content.alignment : "left";
  const revealStagger = content.revealStagger === true;

  const save = (updated: AttributeItem[]) => { onContentChange({ attributes: updated }); };

  const addAttribute = () => {
    const label = inputValue.trim();
    if (!label || attributes.some((a) => a.label === label)) return;
    const url = urlValue.trim();
    const normalizedUrl = url && !url.match(/^https?:\/\//) ? `https://${url}` : url;
    save([...attributes, { id: crypto.randomUUID(), label, icon: selectedIcon, url: normalizedUrl || undefined }]);
    setInputValue("");
    setUrlValue("");
    setSelectedIcon("check");
  };

  const updateIcon = (index: number, icon: string) => {
    const updated = attributes.map((a, i) => (i === index ? { ...a, icon } : a));
    save(updated);
    setEditingIndex(null);
  };

  const updateUrl = (index: number, url: string) => {
    const normalized = url.trim() && !url.trim().match(/^https?:\/\//) ? `https://${url.trim()}` : url.trim();
    const updated = attributes.map((a, i) => (i === index ? { ...a, url: normalized || undefined } : a));
    save(updated);
  };

  const removeAttribute = (index: number) => { save(attributes.filter((_, i) => i !== index)); };

  const SelectedIcon = getIconComponent(selectedIcon);

  return (
    <div className="space-y-4">
      <FieldRow label={t("Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Alignment")}
          value={alignment}
          onChange={(v) => { onContentChange({ alignment: v }); }}
          options={ALIGNMENT_OPTIONS}
        />
      </FieldRow>

      <ChromeSwitchRow
        label={t("Reveal items one by one")}
        help={t("Labels fade in with a staggered cascade as the section scrolls into view")}
        checked={revealStagger}
        onChange={(checked) => { onContentChange({ revealStagger: checked }); }}
      />

      <FieldRow label={t("Feature attributes")}>
        <div className="space-y-2">
          <div className="flex gap-2">
            <Popover open={iconPickerOpen} onOpenChange={setIconPickerOpen}>
              <PopoverTrigger render={<Button type="button" size="sm" variant="outline" className="px-2" />}>
                <SelectedIcon className="h-4 w-4" />
              </PopoverTrigger>
              <PopoverContent className="w-72 p-2" align="start">
                <IconPicker
                  value={selectedIcon}
                  onSelect={(name) => { setSelectedIcon(name); setIconPickerOpen(false); }}
                  gridClass="grid grid-cols-8 gap-1"
                  buttonClass="h-7 w-7 p-0"
                  iconClass="h-3.5 w-3.5"
                  scrollClass="h-48"
                />
              </PopoverContent>
            </Popover>
            <Input
              value={inputValue}
              onChange={(e) => { setInputValue(e.target.value); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addAttribute(); } }}
              placeholder={t("e.g., Wheelchair Accessible")}
              className="flex-1"
            />
            <Button type="button" onClick={addAttribute} size="sm" variant="outline">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <Input
            value={urlValue}
            onChange={(e) => { setUrlValue(e.target.value); }}
            placeholder={t("Link URL (optional)")}
            className="text-sm"
          />
        </div>
      </FieldRow>

      {attributes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attributes.map((attr, index) => {
            const IconComponent = getIconComponent(attr.icon);
            return (
              <Badge key={attr.id ?? index} variant="secondary" className="gap-2 pr-1">
                <Popover open={editingIndex === index} onOpenChange={(open) => { setEditingIndex(open ? index : null); }}>
                  <PopoverTrigger
                    render={<button type="button" className="hover:text-chrome-accent transition-colors" />}
                  >
                    <IconComponent className="h-3 w-3" />
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-2" align="start">
                    <IconPicker
                      value={attr.icon}
                      onSelect={(name) => { updateIcon(index, name); }}
                      gridClass="grid grid-cols-6 gap-1"
                      buttonClass="h-8 w-8 p-0"
                      iconClass="h-4 w-4"
                    />
                  </PopoverContent>
                </Popover>
                {attr.label}
                <Popover open={editingUrlIndex === index} onOpenChange={(open) => { setEditingUrlIndex(open ? index : null); }}>
                  <PopoverTrigger
                    render={
                      <button
                        type="button"
                        className={`transition-colors ${attr.url ? "text-chrome-accent" : "text-chrome-ink-3 hover:text-chrome-accent"}`}
                        title={attr.url ?? t("Add link")}
                      />
                    }
                  >
                    <ExternalLink className="h-3 w-3" />
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-3" align="start">
                    <FieldRow label={t("Link URL (optional)")}>
                      <Input
                        defaultValue={attr.url ?? ""}
                        placeholder="https://example.com"
                        className="h-8 text-sm"
                        onBlur={(e) => { updateUrl(index, e.target.value); }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            updateUrl(index, e.currentTarget.value);
                            setEditingUrlIndex(null);
                          }
                        }}
                      />
                    </FieldRow>
                  </PopoverContent>
                </Popover>
                <button type="button" onClick={() => { removeAttribute(index); }} className="hover:text-chrome-danger transition-colors">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            );
          })}
        </div>
      )}
    </div>
  );
}
