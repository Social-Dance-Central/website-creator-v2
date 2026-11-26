/**
 * @file PresenceStack.tsx
 * @description Page-level collaborator-presence avatar stack (C4d), rendered
 * in the editor toolbar ONLY in collab mode. PAGE-level, not in-text cursors —
 * rich text is opaque/section-level in this editor, so there is no cursor
 * position to show; this answers "who else is on this page right now".
 *
 * Solo (no other collaborators) renders nothing — an empty stack would just be
 * toolbar noise. Self-contained (own TooltipProvider) so it renders correctly
 * standalone in tests.
 */

import { useTranslation } from "react-i18next";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { PresenceUser } from "@/store/editor-store.shared";

interface PresenceStackProps {
  /** OTHER connected collaborators (self already excluded upstream). */
  users: PresenceUser[];
  /** Avatars shown before the rest collapse into a "+K" chip. */
  max?: number;
  className?: string;
}

function initialFor(name: string): string {
  // First actual letter, skipping leading emoji or symbols ("🎉 Alex" → "A").
  return name.match(/\p{L}/u)?.[0]?.toUpperCase() ?? "?";
}

export function PresenceStack({ users, max = 4, className }: PresenceStackProps) {
  const { t } = useTranslation("editor");
  if (users.length === 0) return null;

  const visible = users.slice(0, max);
  const overflow = users.length - visible.length;
  // One accessible name for the whole stack — a screen reader shouldn't have to
  // tab through each avatar to learn who's editing (the per-avatar tooltips are
  // a sighted-pointer affordance on top of this).
  const listLabel = users.map((u) => u.name).join(", ");

  return (
    <TooltipProvider>
      <div
        role="status"
        aria-label={t("Also editing: {{names}}", { names: listLabel })}
        className={cn("flex items-center -space-x-2", className)}
      >
        {visible.map((user) => (
          <Tooltip key={user.id}>
            <TooltipTrigger
              render={
                <span
                  aria-hidden
                  className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-chrome-surface text-[10px] font-bold text-white select-none"
                  style={{ backgroundColor: user.color }}
                />
              }
            >
              {initialFor(user.name)}
            </TooltipTrigger>
            <TooltipContent side="bottom">{user.name}</TooltipContent>
          </Tooltip>
        ))}
        {overflow > 0 && (
          <span
            aria-hidden
            className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-chrome-surface bg-chrome-ink-3 text-[10px] font-bold text-white select-none"
          >
            +{overflow}
          </span>
        )}
      </div>
    </TooltipProvider>
  );
}
