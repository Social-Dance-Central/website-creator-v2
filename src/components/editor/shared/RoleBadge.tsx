/**
 * @file RoleBadge.tsx
 * @description The editor's role marker (§1, decision 1). Says *who* you are —
 * owner / admin / editor / viewer — on the three-step authority ramp
 * (Emotion → Energy Blue → Clarity-neutral, Admin borrows Emotion deeper).
 * Deliberately unlike a STATE badge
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

import { useTranslation } from "react-i18next";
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
// come from the ramp in chrome.css (consumed via var(), not @theme utilities, so
// they're export-safe without a --color- alias). Each var() carries the LIGHT
// literal as a fallback so the badge stays coloured when it renders in a portal
// (DropdownMenu/Popover content mounts on document.body, OUTSIDE [data-editor],
// where the scoped --chrome-role-* tokens are undefined — that's what left the
// page-menu "Owner" tag colourless).
const badge = cva(
  "inline-flex shrink-0 select-none items-center font-bold leading-none",
  {
    variants: {
      role: {
        owner: "bg-[var(--chrome-role-owner-bg,#FBEAF9)] text-[var(--chrome-role-owner-ink,#8A2E96)]",
        admin: "bg-[var(--chrome-role-admin-bg,#F6DCF3)] text-[var(--chrome-role-admin-ink,#7A2A86)]",
        editor: "bg-[var(--chrome-role-editor-bg,#E7EDFE)] text-[var(--chrome-role-editor-ink,#1748CB)]",
        viewer: "bg-[var(--chrome-role-viewer-bg,#F1ECE4)] text-[var(--chrome-role-viewer-ink,#5F5B57)]",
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
  owner: "bg-[var(--chrome-role-owner-dot,#E992F0)]",
  admin: "bg-[var(--chrome-role-admin-dot,#D95FD0)]",
  editor: "bg-[var(--chrome-role-editor-dot,#1B62F3)]",
  viewer: "bg-[var(--chrome-role-viewer-dot,#8C857B)]",
};

export function RoleBadge({ role, size = "md", isSelf, className }: RoleBadgeProps) {
  const { t } = useTranslation("editor");
  const label = t(ROLE_LABEL[role]);
  // The dot is decorative — the label carries the meaning — so it's aria-hidden
  // and the whole chip gets an explicit accessible name that includes "role".
  const accessibleName = isSelf
    ? t("{{label}} role, your role", { label })
    : t("{{label}} role", { label });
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
