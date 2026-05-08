/**
 * @file BackupIndicator.tsx
 * @description Visual indicator showing auto-backup status in the editor header
 */

import { useState, useEffect } from "react";
import { formatDistanceToNow } from "date-fns";
import { Cloud, CloudOff } from "lucide-react";
import { cn } from "@/lib/public/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface BackupIndicatorProps {
  isBackingUp: boolean;
  lastBackupTime: Date | null;
  className?: string;
}

export function BackupIndicator({
  isBackingUp,
  lastBackupTime,
  className,
}: BackupIndicatorProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!lastBackupTime) return;
    const interval = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(interval);
  }, [lastBackupTime]);

  const getStatusText = () => {
    if (isBackingUp) return "Backing up...";
    if (!lastBackupTime) return "No local backup";
    return `Backed up ${formatDistanceToNow(lastBackupTime, { addSuffix: true })}`;
  };

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            className={cn(
              "flex items-center gap-1.5 text-xs text-muted-foreground",
              className
            )}
          >
            {lastBackupTime ? (
              <Cloud
                className={cn(
                  "h-4 w-4 transition-all",
                  isBackingUp
                    ? "animate-pulse text-muted-foreground"
                    : "text-green-500"
                )}
              />
            ) : (
              <CloudOff className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="hidden sm:inline">{getStatusText()}</span>
          </div>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <p>{getStatusText()}</p>
          <p className="text-xs text-muted-foreground">
            Auto-saved to browser storage
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
