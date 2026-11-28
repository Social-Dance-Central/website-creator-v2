/**
 * @file AppHighlightEditor.tsx
 * @description Sections-tab body for a Highlight section (festival app): the spot
 * under the points on the app's home. A logo (shown while no button is on) and a
 * list of buttons — each with its text, link (a page or a URL) and optional custom
 * HTML + CSS — of which up to two can be switched on. Switching on a third turns
 * off the one on longest; with none on, the logo comes back.
 */
import { Sparkle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { LinkTargetField } from "@/components/editor/shared/LinkTargetField";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import {
  MAX_ACTIVE_HIGHLIGHT_BUTTONS,
  readActiveIds,
  readHighlightButtons,
  type HighlightButton,
} from "@/lib/public/app-highlight";
import type { EditorProps } from "./section-editor-props";

type StoredButton = Record<string, unknown> & { id: string };

/** Back to the stored shape (snake_case keys, empty strings dropped). */
function toStored(b: HighlightButton): StoredButton {
  const out: StoredButton = { id: b.id };
  if (b.name) out.name = b.name;
  if (b.label) out.label = b.label;
  if (b.linkType) out.link_type = b.linkType;
  if (b.link) out.link = b.link;
  if (b.html) out.html = b.html;
  if (b.css) out.css = b.css;
  return out;
}

const CODE_CLASS = "min-h-[120px] font-mono text-xs";

export default function AppHighlightEditor({ content, onContentChange, pageId, sections = [] }: EditorProps<"app_highlight">) {
  const { t } = useTranslation("editor");
  const buttons = readHighlightButtons(content);
  // Oldest first, so switching on one more drops the one on longest.
  const active = readActiveIds(content);
  const logo = typeof content.logo === "string" ? content.logo : "";
  const shownNames = buttons.flatMap((b, i) =>
    active.includes(b.id) ? [b.name || b.label || t("Button {{n}}", { n: i + 1 })] : []);

  const save = (next: HighlightButton[], nextActive = active) => {
    // A deleted button can't stay switched on.
    const kept = nextActive.filter((id) => next.some((b) => b.id === id)).slice(-MAX_ACTIVE_HIGHLIGHT_BUTTONS);
    onContentChange({ buttons: next.map(toStored), active: kept.length ? kept : undefined });
  };
  const patchAt = (index: number, patch: Partial<HighlightButton>) => {
    save(buttons.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  };

  return (
    <div className="space-y-4">
      <PanelNote>
        {shownNames.length
          ? t("Under the points now: {{name}}.", { name: shownNames.join(" + ") })
          : t("Under the points now: the logo. Switch a button on to show it instead.")}
      </PanelNote>

      <ImageUpload
        label={t("Logo")}
        value={logo}
        onChange={(url) => { onContentChange({ logo: url || undefined }); }}
        pageId={pageId}
      />
      {logo && (
        <FieldRow label={t("Logo alt text")} help={t("Shown while no button is on. Alt text defaults to the page tagline.")}>
          <Input
            value={typeof content.logo_alt === "string" ? content.logo_alt : ""}
            onChange={(e) => { onContentChange({ logo_alt: e.target.value || undefined }); }}
            placeholder={t("Optional")}
          />
        </FieldRow>
      )}

      <ChromeItemList
        items={buttons}
        getKey={(b) => b.id}
        onReorder={(from, to) => {
          const next = [...buttons];
          const [moved] = next.splice(from, 1);
          if (moved) next.splice(to, 0, moved);
          save(next);
        }}
        onAdd={() => {
          save([...buttons, { id: crypto.randomUUID(), name: "", label: "", linkType: "url", link: "", html: "", css: "" }]);
        }}
        addLabel={t("Add button")}
        emptyLabel={t("No buttons yet")}
        renderItem={(b, index) => ({
          icon: <Sparkle />,
          label: b.name || t("Button {{n}}", { n: index + 1 }),
          onDelete: () => { save(buttons.filter((x) => x.id !== b.id)); },
          name: (
            <InlineTitleInput
              value={b.name}
              onChange={(e) => { patchAt(index, { name: e.target.value }); }}
              placeholder={t("Name, e.g. Tickets 2027")}
              aria-label={t("Button {{n}} name", { n: index + 1 })}
            />
          ),
          control: (
            <div className="space-y-2">
              <ChromeSwitchRow
                label={t("Show under the points")}
                help={t("Up to two at a time: switching on a third switches off the one on longest.")}
                checked={active.includes(b.id)}
                onChange={(on) => {
                  const others = active.filter((id) => id !== b.id);
                  save(buttons, on ? [...others, b.id] : others);
                }}
              />
              <FieldRow label={t("Text")} help={t("The button's text. With custom code it is what screen readers say.")}>
                <Input
                  value={b.label}
                  onChange={(e) => { patchAt(index, { label: e.target.value }); }}
                  placeholder={t("e.g. Get your 2027 pass")}
                />
              </FieldRow>
              <LinkTargetField
                type={b.linkType}
                target={b.link}
                sections={sections}
                idPrefix={`highlight-${b.id}`}
                onChange={({ type, target }) => { patchAt(index, { linkType: type, link: target }); }}
              />
              <FieldRow
                label={t("Custom HTML")}
                help={t("Optional: replaces the default button. The whole button is the link, so don't add links inside. No scripts.")}
              >
                <Textarea
                  value={b.html}
                  onChange={(e) => { patchAt(index, { html: e.target.value }); }}
                  onKeyDown={(e) => { e.stopPropagation(); }}
                  placeholder={'<div class="blob">2027</div>'}
                  className={CODE_CLASS}
                  spellCheck={false}
                />
              </FieldRow>
              <FieldRow label={t("Custom CSS")} help={t("Styles only this button (shapes, colours, animations); it can't change the rest of the app.")}>
                <Textarea
                  value={b.css}
                  onChange={(e) => { patchAt(index, { css: e.target.value }); }}
                  onKeyDown={(e) => { e.stopPropagation(); }}
                  placeholder={".blob { clip-path: polygon(…); background: linear-gradient(…); }"}
                  className={CODE_CLASS}
                  spellCheck={false}
                />
              </FieldRow>
            </div>
          ),
        })}
      />
    </div>
  );
}
