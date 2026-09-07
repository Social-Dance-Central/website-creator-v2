/**
 * @file RoleBadge.tsx
 * @description The editor's role marker (§1, turn 17a). Says *who* you are —
 * owner / admin / editor / viewer — on the brand-arc authority ramp
 * (orchid → violet → blue → slate). Deliberately unlike a STATE badge
 * (`LIVE`/`DRAFT`/`CARE`): a role badge is a tinted fill + coloured dot in
 * sentence case with NO border; a state badge is a bordered, fill-less UPPERCASE
 * chip. They must never be confusable at a glance, so this component is the only
 * thing that renders the tinted+dot form.
 *
 * NOT interactive — no hover, no focus, no button. If a row needs to change a
 * role, that is a `Select` next to the badge, not the badge itself. Permissions
 * always come from the store; never gate UI on this badge's presence.
 *
 * Chrome-only: reads `--chrome-role-*` tokens (defined in chrome.css, scoped to
 * [data-editor], never exported).
 */

import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

export type Role = "owner" | "admin" | "editor" | "viewer";

export interface RoleBadgeProps {
  role: Role;
  /** "sm" = 19px for dense rows (history), "md" = 22px default. */
  size?: "sm" | "md";
  /** Adds "your role" to the accessible name when this is the current user. */
  isSelf?: boolean;
  className?: string;
}

const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

// Each tone is a tinted fill + matching ink; the dot uses the -dot token. Values
// come straight from the ramp in chrome.css (consumed via var(), not @theme
// utilities, so they're export-safe without a --color- alias).
const badge = cva(
  "inline-flex shrink-0 select-none items-center font-bold leading-none",
  {
    variants: {
      role: {
        owner: "bg-[var(--chrome-role-owner-bg)] text-[var(--chrome-role-owner-ink)]",
        admin: "bg-[var(--chrome-role-admin-bg)] text-[var(--chrome-role-admin-ink)]",
        editor: "bg-[var(--chrome-role-editor-bg)] text-[var(--chrome-role-editor-ink)]",
        viewer: "bg-[var(--chrome-role-viewer-bg)] text-[var(--chrome-role-viewer-ink)]",
      },
      size: {
        md: "h-[22px] gap-1.5 rounded-[6px] pl-2 pr-[9px] text-[11px]",
        sm: "h-[19px] gap-[5px] rounded-[5px] pl-1.5 pr-[7px] text-[10px]",
      },
    },
    defaultVariants: { role: "viewer", size: "md" },
  },
);

const dotTone: Record<Role, string> = {
  owner: "bg-[var(--chrome-role-owner-dot)]",
  admin: "bg-[var(--chrome-role-admin-dot)]",
  editor: "bg-[var(--chrome-role-editor-dot)]",
  viewer: "bg-[var(--chrome-role-viewer-dot)]",
};

export function RoleBadge({ role, size = "md", isSelf, className }: RoleBadgeProps) {
  const label = ROLE_LABEL[role];
  // The dot is decorative — the label carries the meaning — so it's aria-hidden
  // and the whole chip gets an explicit accessible name that includes "role".
  const accessibleName = isSelf ? `${label} role, your role` : `${label} role`;
  return (
    <span
      data-slot="role-badge"
      className={cn(badge({ role, size }), className)}
      role="img"
      aria-label={accessibleName}
    >
      <span
        aria-hidden
        className={cn(
          "rounded-full",
          size === "sm" ? "size-[5px]" : "size-[6px]",
          dotTone[role],
        )}
      />
      {label}
    </span>
  );
}
