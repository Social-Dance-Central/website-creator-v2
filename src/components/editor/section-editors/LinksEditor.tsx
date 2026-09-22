import { useTranslation } from "react-i18next";
import { Link } from "lucide-react";
import type { LinkItem } from "@/types";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { buttonConfigFromLinkItem, linkItemFromButtonConfig } from "@/schemas/button";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";

interface LinksEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  sections?: { id: string; label: string }[];
}

export default function LinksEditor({ content, onContentChange, sections }: LinksEditorProps) {
  const { t } = useTranslation("editor");
  const links: LinkItem[] = Array.isArray(content.links) ? (content.links as LinkItem[]) : [];

  const save = (updated: LinkItem[]) => { onContentChange({ links: updated }); };

  const addLink = () => { save([...links, { id: crypto.randomUUID(), label: "", type: "url", target: "" }]); };

  // Merge a partial patch (from the shared button config adapter) into one link.
  // Key-presence semantics: an explicit `undefined` clears that field.
  const updateLinkPatch = (index: number, patch: Record<string, unknown>) => {
    save(links.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const removeLink = (index: number) => { save(links.filter((_, i) => i !== index)); };

  return (
    <div className="space-y-2">
      <PanelFieldLabel>{t("Links")}</PanelFieldLabel>
      <ChromeItemList
        items={links}
        getKey={(link, i) => link.id ?? String(i)}
        reorderable={false}
        onAdd={addLink}
        addLabel={t("Add link")}
        emptyLabel={t("No links yet.")}
        renderItem={(link, index) => ({
          icon: <Link />,
          label: link.label || t("Link {{n}}", { n: index + 1 }),
          onDelete: () => { removeLink(index); },
          name: (
            <span className="text-[13px] font-semibold text-chrome-ink">
              {t("Link {{n}}", { n: index + 1 })}
            </span>
          ),
          control: (
            <ButtonConfigEditor
              value={buttonConfigFromLinkItem(link as unknown as Record<string, unknown>)}
              onChange={(patch) => { updateLinkPatch(index, linkItemFromButtonConfig(patch)); }}
              sections={sections}
              showSubtitle={false}
              showAnimate
              idPrefix={`link-${String(index)}`}
            />
          ),
        })}
      />
    </div>
  );
}
