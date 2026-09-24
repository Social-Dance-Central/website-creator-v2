/**
 * @file BackupIndicator.tsx
 * @description Auto-backup status indicator for the editor toolbar — cloud icon
 * (green when a backup exists), relative "Backed up X ago" text, and a tooltip.
 * Relative time is computed inline (no date-fns dependency) and refreshed on a timer.
 */

import { useState, useEffect } from "react";
import { Cloud, CloudOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { i18nextEditor } from "@/i18n/i18n";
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
  if (seconds < 45) return i18nextEditor.t("just now");
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return i18nextEditor.t("{{minutes}}m ago", { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return i18nextEditor.t("{{hours}}h ago", { hours });
  return i18nextEditor.t("{{days}}d ago", { days: Math.floor(hours / 24) });
}

export function BackupIndicator({ lastBackupTime, className }: BackupIndicatorProps) {
  const { t } = useTranslation("editor");
  const [, setTick] = useState(0);

  // Refresh the relative-time label periodically.
  useEffect(() => {
    if (!lastBackupTime) return;
    const interval = setInterval(() => { setTick((t) => t + 1); }, 30_000);
    return () => { clearInterval(interval); };
  }, [lastBackupTime]);

  const statusText = lastBackupTime
    ? t("Backed up {{time}}", { time: relativeTime(lastBackupTime) })
    : t("No local backup");

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={<div className={cn("flex items-center gap-1.5 text-xs text-muted-foreground", className)} />}
        >
          {lastBackupTime ? (
            <Cloud className="h-4 w-4 text-chrome-confirm transition-all" />
          ) : (
            <CloudOff className="h-4 w-4 text-muted-foreground" />
          )}
          <span className="hidden md:inline">{statusText}</span>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <p>{statusText}</p>
          <p className="text-xs text-muted-foreground">{t("Auto-saved to browser storage")}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
