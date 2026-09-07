/**
 * @file FieldRow.tsx
 * @description The one wrapper for a labelled control in the editor sidebar (§9.2
 * "field model"). label + control + help/error, stacked. Every field in every panel
 * goes through it — nothing hand-rolls a <Label> + control pair. The persistent,
 * visible label is tied to the control by id, and help/error are wired via
 * aria-describedby (generated id when `htmlFor` is omitted), so the control is always
 * programmatically labelled (§10 rules 3, 10). Chrome-only tokens.
 */

import { cloneElement, isValidElement, useId, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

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
  className?: string;
  children: ReactNode;
}

export function FieldRow({
  label,
  help,
  error,
  labelSrOnly,
  htmlFor,
  className,
  children,
}: FieldRowProps) {
  const reactId = useId();
  const controlId = htmlFor ?? `fr-${reactId}`;
  const describedById = help || error ? `${controlId}-desc` : undefined;

  // Wire id + aria-describedby onto a single child control when htmlFor wasn't
  // supplied (so the call site doesn't have to thread ids). Non-element children
  // (Switch rows that manage their own label) are left untouched.
  let control = children;
  if (!htmlFor && isValidElement(children)) {
    const props = children.props as { id?: string; "aria-describedby"?: string };
    control = cloneElement(children as React.ReactElement<Record<string, unknown>>, {
      id: props.id ?? controlId,
      "aria-describedby": [props["aria-describedby"], describedById].filter(Boolean).join(" ") || undefined,
    });
  }

  return (
    <div className={cn("flex flex-col gap-[var(--chrome-label-gap)]", className)}>
      <label
        htmlFor={controlId}
        className={cn(
          "text-[length:var(--chrome-label-size)] font-semibold text-chrome-ink-2",
          labelSrOnly && "sr-only",
        )}
      >
        {label}
      </label>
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
