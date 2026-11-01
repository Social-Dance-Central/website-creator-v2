/**
 * @file ScheduleNoMatch.tsx
 * @description Empty state of the Schedule section when the level/category
 * filters leave nothing (original app wording). Shared by the day grid and the
 * "my schedule" list. Export-safe.
 */
import { SlidersHorizontal } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";

export function NoMatch() {
  const lang = usePublicLanguageCode();
  return (
    <div data-schedule-empty className="py-10 text-center text-muted-foreground">
      <SlidersHorizontal className="mx-auto mb-4 h-12 w-12" aria-hidden />
      <p className="font-medium">{t("scheduleNoMatchTitle", lang)}</p>
      <p className="mt-2 text-sm">{t("scheduleNoMatchHint", lang)}</p>
    </div>
  );
}
