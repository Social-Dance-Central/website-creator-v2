import { useDroppable } from '@dnd-kit/core';
import { cn } from "@/lib/public/utils";

interface DropZoneProps {
  sectionId: number;
  label: string;
  isValidTarget: boolean;
  activeId: number | null;
}

export const DropZone = ({ sectionId, label, isValidTarget, activeId }: DropZoneProps) => {
  const { setNodeRef, isOver } = useDroppable({
    id: `nest-${sectionId}`,
    data: { type: 'nest-target', parentId: sectionId },
    disabled: !isValidTarget || sectionId === activeId,
  });

  // Only show when dragging and this is a valid target
  if (!activeId || !isValidTarget || sectionId === activeId) return null;

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "mt-2 h-10 rounded-lg border-2 border-dashed transition-all flex items-center justify-center text-xs font-medium",
        isOver 
          ? "border-blue-500 bg-blue-500/20 text-blue-600" 
          : "border-muted-foreground/30 bg-muted/30 text-muted-foreground"
      )}
    >
      {isOver ? `📥 Nest under "${label}"` : `Drop to nest under "${label}"`}
    </div>
  );
};
