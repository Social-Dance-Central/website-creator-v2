/**
 * @file ThemedSelect.tsx
 * @description The public site's dropdown: a themed trigger and a listbox the page
 * draws itself, in the site's colours and font. It replaces native `<select>`s on
 * public pages and the staff app: a native select's open list is drawn by the
 * browser/OS, and each one paints it differently (light on a dark site in Firefox,
 * a system menu on macOS, a wheel on phones), so the look was never consistent
 * (BRRAVE ticket form's "Rol de baile").
 *
 * The popup is portalled into the themed root (`[data-theme-root]`) so the theme
 * variables and fonts apply; document.body has neither, and in the editor preview it
 * is the wrong document. The container is resolved after mount, never on open:
 * moving an open popup's portal remounts it, and the lost focus closes it.
 *
 * Export-safe: imports only the shared ui select and public libs.
 */
import { useEffect, useRef, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface ThemedSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface ThemedSelectProps {
  /** id of the trigger button, so a `<label htmlFor>` names and opens it. */
  id?: string;
  /** Current value; "" shows the placeholder, unless an option's value is "" (e.g. "No team"). */
  value: string;
  onChange: (value: string) => void;
  options: readonly ThemedSelectOption[];
  /** Shown while nothing is chosen ("Choose…"). */
  placeholder?: string;
  /** Form field name; base-ui renders a hidden input so native forms still submit it. */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  /** Marks the trigger aria-invalid (red border via the caller's classes). */
  invalid?: boolean;
  /** Trigger classes: callers pass their field look (height, border, fill). */
  className?: string;
  /** Extra popup classes. */
  contentClassName?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

/** Item look on the themed card surface (the vendored item uses editor-chrome tokens). */
const ITEM =
  "cursor-pointer rounded-md px-3 py-2.5 pr-8 text-sm text-card-foreground whitespace-normal focus:bg-foreground/10 focus:text-card-foreground not-data-[variant=destructive]:focus:**:text-card-foreground data-selected:font-semibold";

export function ThemedSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  name,
  required,
  disabled,
  invalid,
  className,
  contentClassName,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: ThemedSelectProps) {
  // "" is "nothing chosen" (placeholder) unless the list offers "" as a real choice.
  const emptyIsChoice = options.some((o) => o.value === "");
  const anchor = useRef<HTMLSpanElement>(null);
  const [container, setContainer] = useState<HTMLElement | undefined>(undefined);
  useEffect(() => {
    setContainer(anchor.current?.closest<HTMLElement>("[data-theme-root]") ?? undefined);
  }, []);

  return (
    <>
      <span ref={anchor} hidden />
      <Select<string>
        value={value === "" && !emptyIsChoice ? null : value}
        onValueChange={(next) => { onChange(next ?? ""); }}
        items={options.map((o) => ({ value: o.value, label: o.label }))}
        name={name}
        required={required}
        disabled={disabled}
      >
        <SelectTrigger
          id={id}
          size="auto"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          aria-invalid={invalid || undefined}
          className={cn(
            "h-10 w-full cursor-pointer text-foreground focus-visible:border-primary focus-visible:ring-primary/30 data-placeholder:text-foreground/60 [&>svg]:opacity-70 data-popup-open:[&>svg]:rotate-180 [&>svg]:transition-transform motion-reduce:[&>svg]:transition-none",
            className,
          )}
        >
          <SelectValue placeholder={placeholder} className="min-w-0 truncate" />
        </SelectTrigger>
        <SelectContent
          container={container}
          alignItemWithTrigger={false}
          aria-label={ariaLabel}
          className={cn(
            "rounded-xl border border-foreground/15 bg-card p-1 text-card-foreground shadow-lg ring-0",
            contentClassName,
          )}
        >
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} disabled={o.disabled} className={ITEM}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
