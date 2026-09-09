/**
 * @file FieldRow.tsx
 * @description The one wrapper for a labelled control in the editor sidebar (§9.2
 * "field model"). label + control + help/error, stacked. Every field in every panel
 * goes through it — nothing hand-rolls a <Label> + control pair. The persistent,
 * visible label is tied to the control by id (generated id when `htmlFor` is
 * omitted; the call site is responsible for matching an explicit `htmlFor` to its
 * own control's `id`), and help/error are ALWAYS wired onto the control via
 * aria-describedby — regardless of whether `htmlFor` was supplied — so the control
 * is always programmatically labelled and described (§10 rules 3, 10). Chrome-only
 * tokens.
 */

import { cloneElement, isValidElement, useId, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** The one chrome field-label styling (§9.2 label size, semibold, chrome-ink-2).
 *  FieldRow uses it internally; standalone labels outside a FieldRow should reuse
 *  this rather than re-typing the class cluster. */
export const fieldLabelClass = "text-[length:var(--chrome-label-size)] font-semibold text-chrome-ink-2";

export interface FieldRowProps {
  /** Sentence case. Persistent and visible — never a placeholder-as-label. */
  label: string;
  /** Wired via aria-describedby. One line; wraps to two at most. */
  help?: string;
  /** Icon + sentence, never a red border alone. Replaces help when present. */
  error?: string;
  /** Set for controls that render their own label (Switch rows). */
  labelSrOnly?: boolean;
  /** Control id. When omitted, one is generated and applied to a single child. */
  htmlFor?: string;
  /** Right-aligned control that rides the label row (e.g. an Upload|URL segmented
   * picker) — it changes what the control below is without changing its height. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function FieldRow({
  label,
  help,
  error,
  labelSrOnly,
  htmlFor,
  action,
  className,
  children,
}: FieldRowProps) {
  const reactId = useId();
  const controlId = htmlFor ?? `fr-${reactId}`;
  const describedById = help || error ? `${controlId}-desc` : undefined;

  // Wire id (only when htmlFor wasn't supplied — the call site is responsible
  // for setting a matching id on its control itself when it passes one) and
  // aria-describedby (always, whenever help/error text is present) onto a
  // single child control. Non-element children (Switch rows that manage their
  // own label) are left untouched.
  let control = children;
  if (isValidElement(children)) {
    const props = children.props as { id?: string; "aria-describedby"?: string };
    const nextProps: Record<string, unknown> = {};
    if (!htmlFor) nextProps.id = props.id ?? controlId;
    if (describedById) {
      nextProps["aria-describedby"] = [props["aria-describedby"], describedById].filter(Boolean).join(" ");
    }
    if (Object.keys(nextProps).length > 0) {
      control = cloneElement(children as React.ReactElement<Record<string, unknown>>, nextProps);
    }
  }

  return (
    <div className={cn("flex flex-col gap-[var(--chrome-label-gap)]", className)}>
      {action && !labelSrOnly ? (
        // Label + right-aligned action share the 26px label row (§3.5); the action
        // (segmented picker) is 26px so the row height is stable.
        <div className="flex min-h-[26px] items-center justify-between gap-2">
          <label
            htmlFor={controlId}
            className={fieldLabelClass}
          >
            {label}
          </label>
          {action}
        </div>
      ) : (
        <label
          htmlFor={controlId}
          className={cn(fieldLabelClass, labelSrOnly && "sr-only")}
        >
          {label}
        </label>
      )}
      {control}
      {error ? (
        <p
          id={describedById}
          className="flex items-start gap-1 text-[length:var(--chrome-help-size)] text-chrome-danger"
        >
          <AlertCircle className="mt-px size-3 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      ) : help ? (
        <p
          id={describedById}
          className="text-[length:var(--chrome-help-size)] text-chrome-ink-3"
        >
          {help}
        </p>
      ) : null}
    </div>
  );
}
