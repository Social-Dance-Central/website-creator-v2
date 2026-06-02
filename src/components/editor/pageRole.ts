/**
 * @file pageRole.ts
 * @description Shared mapping from a page's {@link PageRole} to a human label
 * and Badge variant, used by the page selector (per-item tags) and the editor
 * toolbar (current-page tag) so both stay visually consistent.
 */

import type { PageRole } from "@/lib/supabase/queries";
import type { badgeVariants } from "@/components/ui/badge";
import type { VariantProps } from "class-variance-authority";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

interface RoleBadge {
  label: string;
  variant: BadgeVariant;
}

const ROLE_BADGES: Record<PageRole, RoleBadge> = {
  owner: { label: "Owner", variant: "default" },
  admin: { label: "Admin", variant: "secondary" },
  editor: { label: "Editor", variant: "outline" },
  viewer: { label: "Viewer", variant: "outline" },
};

/** Resolve the label + Badge variant for a page role (defaults to viewer). */
export function getRoleBadge(role: PageRole | undefined): RoleBadge {
  return ROLE_BADGES[role ?? "viewer"];
}
