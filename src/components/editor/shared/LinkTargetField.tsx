/**
 * @file LinkTargetField.tsx
 * @description One shared "where does this link go?" control, used by every editor
 * that configures a link/CTA target (Image, Button, Links, page CTA, Hero CTA).
 *
 * It replaces five near-identical hand-rolled inputs. The user picks a link *type*
 * (URL / WhatsApp / go to a page or section) and, for the "go to" type, chooses an
 * existing **page or section** from a grouped dropdown instead of typing a raw slug
 * or section id.
 *
 * The value is `{ type, target }`, controlled by the host (each host stores those in
 * its own field names). For a page/section target, `target` is the section id — the
 * same shape the runtime resolver (`resolveCtaLink`) already understands: it maps a
 * "page"-mode section id to `/<slug>` and any other section id to a page-aware
 * `#section` anchor. Hosts differ only in which token they store for that type
 * ("scroll" for section editors, "scroll-to-section" for CTA/Hero) — pass it via
 * `scrollType` so stored data stays byte-compatible (no migration).
 */
import { useTranslation } from "react-i18next";
import { sectionOwnsPageUrl, sectionRequiresValidSlug } from "@/lib/page-nodes";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** A selectable link destination (a page-mode section, or any other section). */
export interface LinkTargetOption {
  id: string;
  label: string;
  navigation_mode?: string;
  page_slug?: string;
  hidden_location?: string;
  show?: boolean;
}

/** Sentinel for the "no link" option (an empty Select value isn't allowed). */
const NO_LINK = "none";

interface LinkTargetFieldProps {
  /** Current link type: "" / undefined (no link), "url", "whatsapp", or the scroll token. */
  type: string;
  /** Current target: a URL, phone number, or (for the scroll type) a section id. */
  target: string;
  /** All sections, used to build the page/section dropdown. */
  sections: LinkTargetOption[];
  /** Token this host stores for a page/section target. Default "scroll". */
  scrollType?: "scroll" | "scroll-to-section";
  /** Show a "No link" option (optional links, e.g. an image). Default false. */
  allowNone?: boolean;
  /** Unique-ish id prefix so multiple fields on one panel don't collide. */
  idPrefix?: string;
  onChange: (next: { type: string; target: string }) => void;
}

export function LinkTargetField({
  type,
  target,
  sections,
  scrollType = "scroll",
  allowNone = false,
  idPrefix = "link",
  onChange,
}: LinkTargetFieldProps) {
  const { t } = useTranslation("editor");
  // Both scroll tokens mean "go to a page or section" — normalize for display.
  const isScroll = type === "scroll" || type === "scroll-to-section";
  const selectedType = isScroll ? scrollType : type === "" ? (allowNone ? NO_LINK : "url") : type;

  // Split into three groups: visible pages, hidden pages (own a URL but absent
  // from nav), and everything else (in-page sections). Both page kinds resolve to
  // a real `/<slug>` route via `resolveCtaLink`.
  const visible = sections.filter((s) => s.show !== false);
  const pages = visible.filter((s) => sectionOwnsPageUrl(s) && s.navigation_mode === "page");
  const hiddenPages = visible.filter((s) => sectionOwnsPageUrl(s) && s.navigation_mode === "hidden");
  // Route-owning sections without a URL yet (draft pages) render nowhere, so
  // they are neither a page link nor an in-page anchor.
  const others = visible.filter((s) => !sectionRequiresValidSlug(s));
  const labelFor = (id: string) => sections.find((s) => s.id === id)?.label || id;

  const handleTypeChange = (value: string | null) => {
    if (value === NO_LINK || value === null) {
      onChange({ type: "", target: "" });
      return;
    }
    // Changing type invalidates the old target (a URL isn't a section id, etc.).
    onChange({ type: value, target: "" });
  };

  const targetId = `${idPrefix}-target`;

  return (
    <div className="space-y-2">
      <Select value={selectedType} onValueChange={handleTypeChange}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {allowNone && <SelectItem value={NO_LINK}>{t("No link")}</SelectItem>}
          <SelectItem value="url">{t("Open URL")}</SelectItem>
          <SelectItem value="whatsapp">{t("WhatsApp")}</SelectItem>
          <SelectItem value={scrollType}>{t("Go to page or section")}</SelectItem>
        </SelectContent>
      </Select>

      {selectedType === NO_LINK ? null : isScroll ? (
        <Select value={target} onValueChange={(v) => { onChange({ type, target: v ?? "" }); }}>
          <SelectTrigger id={targetId}>
            <SelectValue placeholder={t("Select a page or section…")}>
              {(v) => {
                // base-ui passes the raw value (a section id); resolve to its label.
                const id = typeof v === "string" ? v : "";
                return id ? labelFor(id) : t("Select a page or section…");
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {pages.length === 0 && hiddenPages.length === 0 && others.length === 0 && (
              <SelectItem value="__none__" disabled>{t("No pages or sections")}</SelectItem>
            )}
            {pages.length > 0 && (
              <SelectGroup>
                <SelectLabel>{t("Pages")}</SelectLabel>
                {pages.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.label || s.id}</SelectItem>
                ))}
              </SelectGroup>
            )}
            {hiddenPages.length > 0 && (
              <SelectGroup>
                <SelectLabel>{t("Hidden pages")}</SelectLabel>
                {hiddenPages.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.label || s.id}</SelectItem>
                ))}
              </SelectGroup>
            )}
            {others.length > 0 && (
              <SelectGroup>
                <SelectLabel>{t("Sections")}</SelectLabel>
                {others.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.label || s.id}</SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
      ) : (
        <>
          <Input
            id={targetId}
            value={target}
            onChange={(e) => { onChange({ type: selectedType, target: e.target.value }); }}
            placeholder={selectedType === "whatsapp" ? "+1234567890" : "https://example.com or /page-slug"}
          />
          {selectedType === "whatsapp" && (
            <p className="text-xs text-chrome-ink-3">{t("Include country code")}</p>
          )}
        </>
      )}
    </div>
  );
}
