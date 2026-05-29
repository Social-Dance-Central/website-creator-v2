/**
 * @file BackupIndicator.tsx
 * @description Auto-backup status indicator for the editor toolbar — cloud icon
 * (green when a backup exists), relative "Backed up X ago" text, and a tooltip.
 * Relative time is computed inline (no date-fns dependency) and refreshed on a timer.
 */

import { useState, useEffect } from "react";
import { Cloud, CloudOff } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface BackupIndicatorProps {
  lastBackupTime: Date | null;
  className?: string;
}

function relativeTime(from: Date): string {
  const seconds = Math.floor((Date.now() - from.getTime()) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${String(minutes)}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)}h ago`;
  return `${String(Math.floor(hours / 24))}d ago`;
}

export function BackupIndicator({ lastBackupTime, className }: BackupIndicatorProps) {
  const [, setTick] = useState(0);

  // Refresh the relative-time label periodically.
  useEffect(() => {
    if (!lastBackupTime) return;
    const interval = setInterval(() => { setTick((t) => t + 1); }, 30_000);
    return () => { clearInterval(interval); };
  }, [lastBackupTime]);

  const statusText = lastBackupTime
    ? `Backed up ${relativeTime(lastBackupTime)}`
    : "No local backup";

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={cn("flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
            {lastBackupTime ? (
              <Cloud className="h-4 w-4 text-green-500 transition-all" />
            ) : (
              <CloudOff className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="hidden md:inline">{statusText}</span>
          </div>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <p>{statusText}</p>
          <p className="text-xs text-muted-foreground">Auto-saved to browser storage</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
