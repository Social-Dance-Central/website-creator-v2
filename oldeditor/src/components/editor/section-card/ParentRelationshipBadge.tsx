/**
 * @file ParentRelationshipBadge.tsx
 * @description Badge component showing parent-child relationship for nested sections
 */

import { CornerDownRight } from "lucide-react";
import { cn } from "@/lib/public/utils";
import type { ParentInfo } from "./types";

interface ParentRelationshipBadgeProps {
  parentInfo: ParentInfo;
  onRemoveParent: () => void;
}

export const ParentRelationshipBadge = ({ 
  parentInfo, 
  onRemoveParent 
}: ParentRelationshipBadgeProps) => {
  return (
    <div className={cn(
      "flex items-center gap-1.5 text-xs px-2 py-1 rounded-md w-fit",
      parentInfo.type === "submenu" && "bg-blue-500/10 text-blue-600",
      parentInfo.type === "hidden" && "bg-purple-500/10 text-purple-600"
    )}>
      <CornerDownRight className="h-3 w-3 shrink-0" />
      {parentInfo.type === "submenu" && (
        <span className="truncate">Under: <strong>{parentInfo.label}</strong></span>
      )}
      {parentInfo.type === "hidden" && (
        <span className="truncate">On page: <strong>/{parentInfo.slug}</strong></span>
      )}
      <button
        onClick={onRemoveParent}
        className="ml-1 hover:text-destructive transition-colors shrink-0"
        title="Remove from parent"
      >
        ✕
      </button>
    </div>
  );
};
