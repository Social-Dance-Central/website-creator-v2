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
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { popupSurfaceFor } from "@/lib/public/painted-background";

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

/** Item look: the popup's own text colour (the vendored item uses editor-chrome tokens). */
const ITEM =
  "cursor-pointer rounded-md px-3 py-2.5 pr-8 text-sm text-inherit whitespace-normal focus:bg-[color-mix(in_oklab,var(--ts-fg,var(--foreground))_14%,transparent)] focus:text-inherit not-data-[variant=destructive]:focus:**:text-inherit data-selected:font-semibold";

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
  const trigger = useRef<HTMLButtonElement>(null);
  // The list wears the colours where its field sits (read on open: the section, not the
  // theme's card colour, which was green on BRRAVE's red ticket section).
  const [surface, setSurface] = useState<CSSProperties>({});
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
        onOpenChange={(open) => { if (open) setSurface(popupSurfaceFor(trigger.current)); }}
      >
        <SelectTrigger
          ref={trigger}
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
          style={surface}
          className={cn(
            "rounded-xl border border-[color-mix(in_oklab,var(--ts-fg,var(--foreground))_20%,transparent)] bg-[var(--ts-bg,var(--card))] p-1 text-[var(--ts-fg,var(--card-foreground))] shadow-lg ring-0 backdrop-blur-xl",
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
