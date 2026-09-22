/**
 * @file ChromeSearchField.tsx
 * @description The one search/filter input for the editor's master lists (Blog,
 * Pages, Sections) — a 36px field with a leading search glyph, matching the
 * `<PanelList>` filter row. Callers own the query state and filter their list by
 * title. Chrome-only tokens.
 */

import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface ChromeSearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}

export function ChromeSearchField({
  value,
  onChange,
  placeholder = "Search",
  className,
  autoFocus,
}: ChromeSearchFieldProps) {
  const { t } = useTranslation("editor");
  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-chrome-ink-3" />
      <Input
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => { onChange(e.target.value); }}
        placeholder={t(placeholder)}
        aria-label={t(placeholder)}
        className="text-[13px]"
        // Inline height/left-padding beat the unlayered field-model rule in
        // chrome.css (height:34 + padding-inline:10); 36px reads a touch less
        // compact and 34px left-pad clears the glyph — same as the PanelList filter.
        style={{ height: 36, minHeight: 36, paddingLeft: 34 }}
      />
    </div>
  );
}
