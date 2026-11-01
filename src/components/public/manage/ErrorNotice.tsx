/**
 * @file ErrorNotice.tsx
 * @description How `/manage` shows a failure: one short, translated sentence
 * (see manage-errors.ts) and, when the backend said more, its raw message in a
 * collapsed "Technical details" line for debugging. Takes the caught value
 * itself so the text follows the site language. Export-safe.
 */
import type { ReactNode } from "react";
import { friendlyManageError } from "@/lib/public/manage-errors";
import { useManageText } from "./manage-ui";

export function ErrorNotice({
  error,
  className = "mt-3 text-sm text-red-700",
  action,
}: {
  /** Whatever was thrown (an OrganizerApiError, or anything). */
  error: unknown;
  className?: string;
  /** Rendered after the text, e.g. a Retry button. */
  action?: ReactNode;
}) {
  const text = useManageText();
  const friendly = friendlyManageError(error);
  const message = text(friendly.key, friendly.vars);
  const showDetail = friendly.detail !== "" && !friendly.detail.endsWith(message);
  return (
    <div className={className} role="alert">
      <div className={action ? "flex items-center justify-between gap-3" : undefined}>
        <p>{message}</p>
        {action}
      </div>
      {showDetail && (
        <details className="mt-1 text-xs opacity-70">
          <summary className="cursor-pointer">{text("errDetails")}</summary>
          <code className="mt-1 block break-words">{friendly.detail}</code>
        </details>
      )}
    </div>
  );
}
