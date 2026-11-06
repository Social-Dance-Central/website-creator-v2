/**
 * @file ScheduleTutorial.tsx
 * @description The first-visit "Plan your schedule!" popup from the original
 * festival app: three rows (bookmark, see only yours, share) and a "Got it!"
 * button. ScheduleSection opens it once per visitor, after mount, on public pages
 * only (never in the editor preview). Copy adapts to where the controls are:
 * the app header (eye + bookmark buttons) or the section's own controls.
 * Portalled into the page's themed root so it inherits the theme. Export-safe.
 */
import { Bookmark, Eye } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { APP_Z } from "@/components/public/app-layers";
import { Button } from "@/components/ui/button";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import { getSocialIcon } from "@/components/public/social-icons";

/** Site-neutral localStorage flag: the visitor has dismissed the tutorial. */
export const SCHEDULE_TUTORIAL_KEY = "schedule-tutorial-seen";

interface ScheduleTutorialProps {
  open: boolean;
  onClose: () => void;
  /** The page's themed root (portal target). */
  container: HTMLElement | undefined;
  /** The bookmark controls live in the app header (else in the section). */
  inHeader: boolean;
}

function Row({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
        {icon}
      </span>
      <div>
        <p className="font-bold">{title}</p>
        <p className="text-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

export default function ScheduleTutorial({ open, onClose, container, inHeader }: ScheduleTutorialProps) {
  const lang = usePublicLanguageCode();
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        container={container}
        layerClassName={APP_Z.dialog}
        overlayClassName="bg-black/80 supports-backdrop-filter:backdrop-blur-none"
        className="w-[calc(100%-2rem)] max-w-sm gap-5 rounded-3xl border border-white/10 bg-card p-6 text-foreground sm:max-w-sm"
      >
        <DialogTitle className="text-xl font-bold uppercase" style={{ fontFamily: "var(--font-heading)" }}>
          {t("tutorialTitle", lang)}
        </DialogTitle>
        <DialogDescription render={<div />} className="space-y-4 text-foreground">
          <Row icon={<Bookmark className="h-5 w-5" aria-hidden />} title={t("tutorialBookmarkTitle", lang)}>
            {t(inHeader ? "tutorialBookmarkHeader" : "tutorialBookmarkInline", lang)}
          </Row>
          <Row icon={<Eye className="h-5 w-5" aria-hidden />} title={t("tutorialSeeTitle", lang)}>
            {t(inHeader ? "tutorialSeeHeader" : "tutorialSeeInline", lang)}
          </Row>
          <Row icon={getSocialIcon("instagram")} title={t("tutorialShareTitle", lang)}>
            {t("tutorialShareBody", lang)}
          </Row>
        </DialogDescription>
        <Button onClick={onClose} className="h-auto w-full rounded-full py-4 font-bold">
          {t("notifyGotIt", lang)}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
