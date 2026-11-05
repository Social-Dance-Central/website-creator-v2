/**
 * @file NodeSlugInput.tsx
 * @description Slug input with reserved + duplicate validation, used by
 * PageDetail's "Page settings" group.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPageSlugError, getPageSlugHint, normalizePageSlug, normalizePageSlugWhileTyping } from "@/lib/slug";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";

export function NodeSlugInput({
  value,
  otherSlugs,
  onChange,
}: {
  value: string;
  otherSlugs: string[];
  onChange: (slug: string) => void;
}) {
  const { t } = useTranslation("editor");
  // Same rules as the DB trigger (src/lib/slug.ts is the single source of truth).
  // An empty slug is allowed (draft page) and only gets a neutral hint.
  const error = useMemo(() => getPageSlugError(value, otherSlugs), [value, otherSlugs]);
  const hint = error ? null : getPageSlugHint(value);

  return (
    <div>
      <PanelFieldLabel>{t("Page URL")}</PanelFieldLabel>
      <div className="flex items-center gap-1">
        <span className="text-xs text-chrome-ink-3">/</span>
        <Input
          value={value}
          onChange={(e) => { onChange(normalizePageSlugWhileTyping(e.target.value)); }}
          onBlur={() => {
            // Tidy hyphens; never blank a typed slug (the format error stays visible).
            const normalized = normalizePageSlug(value);
            if (normalized && normalized !== value) onChange(normalized);
          }}
          placeholder="page-url"
          className={cn("h-9", error && "border-chrome-danger focus-visible:ring-chrome-danger")}
        />
      </div>
      {error && (
        <div className="mt-1 flex items-center gap-1 text-xs text-chrome-danger">
          <AlertCircle className="h-3 w-3" />
          <span>{error}</span>
        </div>
      )}
      {hint && <p className="mt-1 text-xs text-chrome-ink-3">{hint}</p>}
    </div>
  );
}
